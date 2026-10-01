import { Hono } from "hono";
import { storage } from "../../storage";
import { insertFloorplanRoomSchema, insertCostItemSchema } from "@database/schema";
import { canAccessProject } from "../../services/project-access";
import { resolveAddressRole } from "../../rbac";
import { removeManagedAssets, storeUploadedAsset } from "../../services/assets";
import { checkStorageLimit, entitlementMessages } from "../../entitlements";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { toUploadedFile } from "../lib/multipart";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

const updateFloorplanRoomSchema = insertFloorplanRoomSchema
  .pick({ name: true, x: true, y: true, polygon: true, color: true })
  .partial();

// Floorplan rooms and assets hang off an address, which the
// /api/projects/:projectId/* middleware doesn't cover, so check address
// membership directly (same roles as canAccessProject: viewers are read-only).
async function canUseAddress(c: import("hono").Context<{ Variables: AuthVariables }>, addressId: string | undefined, write: boolean) {
  if (!addressId) return false;
  const userId = c.get("user")!.claims.sub;
  const [address, membership] = await Promise.all([
    storage.getAddress(addressId),
    storage.getAddressMembership(addressId, userId),
  ]);
  const role = resolveAddressRole(address, membership, userId);
  return Boolean(role) && (!write || ["owner", "manager", "collaborator"].includes(role!));
}
const floorplanDenied = (c: import("hono").Context) => c.json({ message: "Floorplan access denied" }, 403);

const floorplanRoutes = new Hono<{ Variables: AuthVariables }>();

floorplanRoutes.get("/api/projects/:projectId/floorplan-rooms", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const address = await storage.getAddress(project.addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }

    const [addressRooms, projectRooms] = await Promise.all([
      storage.getAddressFloorplanRooms(project.addressId),
      storage.getFloorplanRoomsByProjectId(project.id),
    ]);

    const scope = project.useAddressFloorplan ? "address" : "project";

    const rooms = scope === "address" || (projectRooms.length === 0 && addressRooms.length > 0) ? addressRooms : projectRooms;
    const effectiveFloorplanUrl = scope === "address" ? address.floorplanUrl ?? null : project.floorplanUrl;

    return c.json({
      scope,
      rooms,
      useAddressFloorplan: project.useAddressFloorplan,
      addressId: project.addressId,
      projectId: project.id,
      addressFloorplanUrl: address.floorplanUrl ?? null,
      projectFloorplanUrl: project.floorplanUrl,
      effectiveFloorplanUrl,
      addressRoomCount: addressRooms.length,
      projectRoomCount: projectRooms.length,
    });
  } catch (error) {
    console.error("Error fetching floorplan rooms:", error);
    return c.json({ message: "Failed to fetch floorplan rooms" }, 500);
  }
});

floorplanRoutes.post("/api/floorplan-rooms", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertFloorplanRoomSchema.parse(body);
    if (!(await canUseAddress(c, data.addressId, true))) return floorplanDenied(c);

    const address = await storage.getAddress(data.addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }
    if (address.isArchived) {
      return c.json({ message: "This address is archived and can't accept new floorplan rooms. Unarchive it first." }, 409);
    }

    if (data.projectId) {
      const project = await storage.getProject(data.projectId);
      if (!project) {
        return c.json({ message: "Project not found" }, 404);
      }
      if (project.addressId !== data.addressId) {
        return c.json({ message: "Project does not belong to provided address" }, 400);
      }
      if (project.isArchived) {
        return c.json({ message: "This project is archived and can't accept new floorplan rooms. Unarchive it first." }, 409);
      }
    }

    const room = await storage.createFloorplanRoom({
      ...data,
      projectId: data.projectId ?? null,
    });
    return c.json(room);
  } catch (error) {
    console.error("Error creating floorplan room:", error);
    return c.json({ message: "Failed to create floorplan room" }, 400);
  }
});

floorplanRoutes.patch("/api/floorplan-rooms/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const existing = await storage.getFloorplanRoom(id);
    if (!existing) {
      return c.json({ message: "Floorplan room not found" }, 404);
    }
    if (!(await canUseAddress(c, existing.addressId, true))) return floorplanDenied(c);
    {
      const [address, project] = await Promise.all([
        storage.getAddress(existing.addressId),
        existing.projectId ? storage.getProject(existing.projectId) : Promise.resolve(undefined),
      ]);
      if (address?.isArchived || project?.isArchived) {
        return c.json({ message: "This is archived and its floorplan can't be edited. Unarchive it first." }, 409);
      }
    }
    const body = await readJsonBody(c);
    const data = updateFloorplanRoomSchema.parse(body);
    const room = await storage.updateFloorplanRoom(id, data);
    return c.json(room);
  } catch (error) {
    console.error("Error updating floorplan room:", error);
    return c.json({ message: "Failed to update floorplan room" }, 400);
  }
});

floorplanRoutes.delete("/api/floorplan-rooms/:id", requireAuth, async (c) => {
  try {
    const existing = await storage.getFloorplanRoom(c.req.param("id"));
    if (!existing) {
      return c.json({ message: "Floorplan room not found" }, 404);
    }
    if (!(await canUseAddress(c, existing.addressId, true))) return floorplanDenied(c);
    await storage.deleteFloorplanRoom(existing.id);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting floorplan room:", error);
    return c.json({ message: "Failed to delete floorplan room" }, 500);
  }
});

// Cost item routes
floorplanRoutes.get("/api/phases/:phaseId/cost-items", requireAuth, async (c) => {
  try {
    const phase = await storage.getPhase(c.req.param("phaseId"));
    if (!phase || !(await canAccessProject(phase.projectId, c.get("user")!.claims.sub, false))) {
      return c.json({ message: "Cost access denied" }, 403);
    }
    const items = await storage.getCostItemsByPhaseId(c.req.param("phaseId"));
    return c.json(items);
  } catch (error) {
    console.error("Error fetching cost items:", error);
    return c.json({ message: "Failed to fetch cost items" }, 500);
  }
});

floorplanRoutes.post("/api/cost-items", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertCostItemSchema.parse(body);
    const phase = await storage.getPhase(data.phaseId);
    if (!phase || !(await canAccessProject(phase.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Cost access denied" }, 403);
    }
    if (phase.isArchived) {
      return c.json({ message: "This phase is archived and can't accept new cost items. Unarchive it first." }, 409);
    }
    const item = await storage.createCostItem(data);
    return c.json(item);
  } catch (error) {
    console.error("Error creating cost item:", error);
    return c.json({ message: "Failed to create cost item" }, 400);
  }
});

floorplanRoutes.patch("/api/cost-items/:id", requireAuth, async (c) => {
  try {
    const existing = await storage.getCostItem(c.req.param("id"));
    const phase = existing ? await storage.getPhase(existing.phaseId) : undefined;
    if (!phase || !(await canAccessProject(phase.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Cost access denied" }, 403);
    }
    const body = await readJsonBody(c);
    const data = insertCostItemSchema.partial().omit({ phaseId: true }).parse(body);
    for (const value of [data.estimatedCost, data.actualCost]) {
      if (value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        return c.json({ message: "Invalid amount" }, 400);
      }
    }
    const item = await storage.updateCostItem(c.req.param("id"), data);
    return c.json(item);
  } catch (error) {
    console.error("Error updating cost item:", error);
    return c.json({ message: "Failed to update cost item" }, 400);
  }
});

floorplanRoutes.delete("/api/cost-items/:id", requireAuth, async (c) => {
  try {
    const existing = await storage.getCostItem(c.req.param("id"));
    const phase = existing ? await storage.getPhase(existing.phaseId) : undefined;
    if (!phase || !(await canAccessProject(phase.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Cost access denied" }, 403);
    }
    await storage.deleteCostItem(c.req.param("id"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting cost item:", error);
    return c.json({ message: "Failed to delete cost item" }, 400);
  }
});

floorplanRoutes.delete("/api/floorplan-assets/:id", requireAuth, async (c) => {
  try {
    const asset = await storage.getFloorplanAsset(c.req.param("id"));
    if (!asset) {
      return c.json({ message: "Floorplan asset not found" }, 404);
    }
    if (!(await canUseAddress(c, asset.addressId, true))) return floorplanDenied(c);
    const rollbackAssets = await removeManagedAssets([asset.url]);
    try {
      await storage.deleteFloorplanAsset(asset.id);
    } catch (error) {
      await rollbackAssets();
      throw error;
    }
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting floorplan asset:", error);
    return c.json({ message: "Failed to delete floorplan asset" }, 500);
  }
});

// Upload floorplan image
floorplanRoutes.post("/api/upload/floorplan", requireAuth, async (c) => {
  try {
    const form = await c.req.parseBody();
    const file = await toUploadedFile(form.floorplan);
    if (!file) {
      return c.json({ message: "No file uploaded" }, 400);
    }

    const addressId = (form.addressId as string | undefined)?.trim();
    if (!addressId) {
      return c.json({ message: "addressId is required" }, 400);
    }

    if (!(await canUseAddress(c, addressId, true))) return floorplanDenied(c);
    const address = await storage.getAddress(addressId);
    if (!address) {
      return c.json({ message: "Address not found" }, 404);
    }
    if (address.isArchived) {
      return c.json({ message: "This address is archived and can't accept new floorplans. Unarchive it first." }, 409);
    }

    const label = (form.label as string | undefined)?.trim() || null;
    const projectId = (form.projectId as string | undefined)?.trim() || null;
    if (projectId) {
      const project = await storage.getProject(projectId);
      if (!project || project.addressId !== addressId) {
        return c.json({ message: "Project does not belong to provided address" }, 400);
      }
      if (project.isArchived) {
        return c.json({ message: "This project is archived and can't accept new floorplans. Unarchive it first." }, 409);
      }
    }

    const storageLimit = await checkStorageLimit(file.size);
    if (!storageLimit.allowed) {
      return c.json({ message: entitlementMessages.storageBytes(storageLimit.limit) }, 403);
    }

    const userId = c.get("user")?.claims.sub;
    const { url } = await storeUploadedAsset("floorplans", file, {
      addressId,
      projectId,
      uploadedBy: userId,
    });

    const asset = await storage.createFloorplanAsset({
      addressId,
      projectId: projectId && projectId.length ? projectId : undefined,
      uploadedBy: userId,
      label: label && label.length ? label : undefined,
      url,
    });

    return c.json({ url, asset });
  } catch (error) {
    console.error("Error uploading floorplan:", error);
    return c.json({ message: "Failed to upload floorplan" }, 500);
  }
});

export default floorplanRoutes;
