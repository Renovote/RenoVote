import { Hono } from "hono";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { storage } from "../../storage";
import { insertAddressSchema, insertAddressInvitationSchema } from "@database/schema";
import {
  assertPredefinedRole,
  buildAddressScope,
  canManageOwnerAssignments,
  resolveAddressRole,
  roleHasPermission,
} from "../../rbac";
import { canAccessAddress } from "../../services/project-access";
import { fetchLinkMetadata, linkMetadataErrorMessage } from "../../adapters/link-metadata";
import { collectOwnedAssetKeys, purgeAssetKeys } from "../../services/assets";
import { archiveAddress, NotFoundError, unarchiveAddress } from "../../services/archive";
import { EntitlementLimitError } from "../../entitlements";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const addressesRoutes = new Hono<{ Variables: AuthVariables }>();

addressesRoutes.get("/api/addresses", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addresses = await storage.getAddressesByUserId(userId);
    return c.json(addresses);
  } catch (error) {
    console.error("Error fetching addresses:", error);
    return c.json({ message: "Failed to fetch addresses" }, 500);
  }
});

addressesRoutes.post("/api/addresses", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const body = await c.req.json().catch(() => ({}));
    const data = insertAddressSchema.parse({ ...body, userId });
    const address = await storage.createAddress(data);
    return c.json(address);
  } catch (error) {
    console.error("Error creating address:", error);
    return c.json({ message: "Failed to create address" }, 400);
  }
});

addressesRoutes.patch("/api/addresses/:id", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const id = c.req.param("id");
    const address = await storage.getAddress(id);

    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    if (address.userId !== userId) {
      return c.json({ message: "Unauthorized to update this address" }, 403);
    }
    if (address.isArchived) {
      return c.json({ message: "This address is archived and can't be edited. Unarchive it first." }, 409);
    }

    const body = await c.req.json().catch(() => ({}));
    const updateData = insertAddressSchema.partial().omit({ userId: true }).parse(body);
    const updatedAddress = await storage.updateAddress(id, updateData);
    return c.json(updatedAddress);
  } catch (error) {
    console.error("Error updating address:", error);
    return c.json({ message: "Failed to update address" }, 400);
  }
});

addressesRoutes.post("/api/addresses/:id/archive", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const id = c.req.param("id");
    const address = await storage.getAddress(id);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }
    if (address.userId !== userId) {
      return c.json({ message: "Unauthorized to archive this address" }, 403);
    }
    await archiveAddress(id);
    return c.json(await storage.getAddress(id));
  } catch (error) {
    console.error("Error archiving address:", error);
    return c.json({ message: "Failed to archive address" }, 500);
  }
});

addressesRoutes.post("/api/addresses/:id/unarchive", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const id = c.req.param("id");
    const address = await storage.getAddress(id);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }
    if (address.userId !== userId) {
      return c.json({ message: "Unauthorized to unarchive this address" }, 403);
    }
    const result = await unarchiveAddress(id);
    return c.json({ address: await storage.getAddress(id), ...result });
  } catch (error) {
    if (error instanceof EntitlementLimitError || error instanceof NotFoundError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error unarchiving address:", error);
    return c.json({ message: "Failed to unarchive address" }, 500);
  }
});

addressesRoutes.delete("/api/addresses/:id", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const id = c.req.param("id");
    const address = await storage.getAddress(id);

    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    if (address.userId !== userId) {
      return c.json({ message: "Unauthorized to delete this address" }, 403);
    }

    // Collected first: the cascade only nulls the ownership columns, so afterwards
    // nothing would say whose the files were.
    const projectIds = (await storage.getProjectsByAddressId(id)).map((project) => project.id);
    const keys = await collectOwnedAssetKeys({ addressId: id, projectIds });
    await storage.deleteAddress(id);
    await purgeAssetKeys(keys);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting address:", error);
    return c.json({ message: "Failed to delete address" }, 500);
  }
});

addressesRoutes.post("/api/addresses/:id/set-default", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const id = c.req.param("id");
    const address = await storage.getAddress(id);

    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    if (address.userId !== userId) {
      return c.json({ message: "Unauthorized to modify this address" }, 403);
    }

    await storage.setDefaultAddress(userId, id);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error setting default address:", error);
    return c.json({ message: "Failed to set default address" }, 500);
  }
});

addressesRoutes.get("/api/addresses/:addressId/floorplans", requireAuth, async (c) => {
  try {
    const addressId = c.req.param("addressId");
    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }
    if (!(await canAccessAddress(addressId, c.get("user")!.claims.sub))) {
      return c.json({ message: "Unauthorized to view this address's floorplans" }, 403);
    }

    const assets = await storage.getFloorplanAssetsByAddress(addressId);
    return c.json(assets);
  } catch (error) {
    console.error("Error fetching floorplan assets:", error);
    return c.json({ message: "Failed to fetch floorplan assets" }, 500);
  }
});

// Product/link metadata preview. Fetching stays behind the adapter boundary.
addressesRoutes.post("/api/scrape-url", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const url = body?.url;
    if (typeof url !== "string" || !url.trim()) {
      return c.json({ message: "URL is required" }, 400);
    }
    const metadata = await fetchLinkMetadata(url);
    return c.json({ ...metadata, imageUrl: metadata.imageUrl ?? "" });
  } catch (error: any) {
    console.warn("Product metadata unavailable:", linkMetadataErrorMessage(error));
    return c.json({ message: linkMetadataErrorMessage(error) }, 422);
  }
});

// Address membership routes
addressesRoutes.get("/api/addresses/:addressId/memberships", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.view")) {
      return c.json({ message: "Unauthorized to view memberships" }, 403);
    }

    const memberships = await storage.getAddressMemberships(addressId);
    return c.json(memberships);
  } catch (error) {
    console.error("Error fetching address memberships:", error);
    return c.json({ message: "Failed to fetch address memberships" }, 500);
  }
});

addressesRoutes.post("/api/addresses/:addressId/memberships", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");

    const schema = z.object({
      userId: z.string().min(1),
      role: z.enum(["owner", "manager", "collaborator", "viewer"]).default("viewer"),
    });
    const body = await c.req.json().catch(() => ({}));
    const validatedData = schema.parse(body);

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.manage")) {
      return c.json({ message: "Unauthorized to add members" }, 403);
    }

    assertPredefinedRole(validatedData.role);

    if (validatedData.role === "owner" && !canManageOwnerAssignments(requesterRole)) {
      return c.json({ message: "Only owners can assign the owner role" }, 403);
    }

    const membership = await storage.createAddressMembership({
      addressId,
      userId: validatedData.userId,
      role: validatedData.role,
      scope: buildAddressScope(addressId),
    });
    return c.json(membership);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ message: "Invalid request data", errors: error.errors }, 400);
    }
    console.error("Error creating address membership:", error);
    return c.json({ message: "Failed to create address membership" }, 400);
  }
});

addressesRoutes.patch("/api/addresses/:addressId/memberships/:memberId/role", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");
    const memberId = c.req.param("memberId");

    const schema = z.object({
      role: z.enum(["owner", "manager", "collaborator", "viewer"]),
    });
    const body = await c.req.json().catch(() => ({}));
    const validatedData = schema.parse(body);

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.manage")) {
      return c.json({ message: "Unauthorized to change member roles" }, 403);
    }

    assertPredefinedRole(validatedData.role);

    if (memberId === address.userId) {
      return c.json({ message: "Cannot change the owner role" }, 400);
    }

    if (validatedData.role === "owner" && !canManageOwnerAssignments(requesterRole)) {
      return c.json({ message: "Only owners can assign the owner role" }, 403);
    }

    const membership = await storage.updateAddressMembershipRole(addressId, memberId, validatedData.role);
    return c.json(membership);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ message: "Invalid request data", errors: error.errors }, 400);
    }
    console.error("Error updating address membership role:", error);
    return c.json({ message: "Failed to update address membership role" }, 400);
  }
});

addressesRoutes.delete("/api/addresses/:addressId/memberships/:memberId", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");
    const memberId = c.req.param("memberId");

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.manage")) {
      return c.json({ message: "Unauthorized to remove members" }, 403);
    }

    if (memberId === address.userId) {
      return c.json({ message: "Cannot remove the address owner" }, 400);
    }

    await storage.deleteAddressMembership(addressId, memberId);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting address membership:", error);
    return c.json({ message: "Failed to delete address membership" }, 500);
  }
});

// Address invitation routes
addressesRoutes.get("/api/addresses/:addressId/invitations", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.view")) {
      return c.json({ message: "Unauthorized to view invitations" }, 403);
    }

    const invitations = await storage.getAddressInvitations(addressId);
    return c.json(invitations);
  } catch (error) {
    console.error("Error fetching address invitations:", error);
    return c.json({ message: "Failed to fetch address invitations" }, 500);
  }
});

addressesRoutes.post("/api/addresses/:addressId/invitations", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");
    const body = await c.req.json().catch(() => ({}));
    const { email, role } = body ?? {};

    if (typeof email !== "string" || email.trim().length === 0) {
      return c.json({ message: "Email is required" }, 400);
    }

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.invite")) {
      return c.json({ message: "Unauthorized to invite members" }, 403);
    }

    const normalizedRole = (role ?? "viewer") as string;
    assertPredefinedRole(normalizedRole);

    if (normalizedRole === "owner" && !canManageOwnerAssignments(requesterRole)) {
      return c.json({ message: "Only owners can assign the owner role" }, 403);
    }

    const token = randomBytes(32).toString("hex");

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const data = insertAddressInvitationSchema.parse({
      addressId,
      email: email.toLowerCase(),
      role: normalizedRole,
      token,
      invitedBy: userId,
      scope: buildAddressScope(addressId),
      expiresAt,
      status: "pending",
    });

    const invitation = await storage.createAddressInvitation(data);
    return c.json(invitation);
  } catch (error) {
    console.error("Error creating address invitation:", error);
    return c.json({ message: "Failed to create address invitation" }, 400);
  }
});

addressesRoutes.delete("/api/addresses/:addressId/invitations/:invitationId", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");
    const invitationId = c.req.param("invitationId");

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.invite")) {
      return c.json({ message: "Unauthorized to cancel invitations" }, 403);
    }

    await storage.deleteAddressInvitation(invitationId);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error canceling address invitation:", error);
    return c.json({ message: "Failed to cancel address invitation" }, 500);
  }
});

addressesRoutes.post("/api/addresses/:addressId/invitations/:invitationId/resend", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.param("addressId");
    const invitationId = c.req.param("invitationId");

    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const requesterMembership = await storage.getAddressMembership(addressId, userId);
    const requesterRole = resolveAddressRole(address, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "address.members.invite")) {
      return c.json({ message: "Unauthorized to resend invitations" }, 403);
    }

    const invitation = await storage.getAddressInvitation(invitationId);
    if (!invitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const updated = await storage.updateAddressInvitation(invitationId, {
      token,
      expiresAt,
      status: "pending",
    });

    return c.json(updated);
  } catch (error) {
    console.error("Error resending address invitation:", error);
    return c.json({ message: "Failed to resend address invitation" }, 500);
  }
});

export default addressesRoutes;
