import { Hono } from "hono";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { auth } from "../../auth";
import { storage } from "../../storage";
import { insertProjectInvitationSchema, type User } from "@database/schema";
import {
  assertPredefinedRole,
  buildProjectScope,
  canManageOwnerAssignments,
  resolveProjectRole,
  roleHasPermission,
} from "../../rbac";
import {
  checkCollaboratorLimit,
  entitlementMessages,
  EntitlementLimitError,
  withEntitlementLock,
} from "../../entitlements";
import { sendProjectInvitationEmail } from "../../email";
import { requireAuth, type AuthVariables } from "../middleware/auth";

function formatUserDisplayName(user: User): string {
  const parts = [user.firstName, user.lastName]
    .map((part) => (part ?? "").trim())
    .filter((part) => part.length);

  if (parts.length) {
    return parts.join(" ");
  }

  const name = (user.name ?? "").trim();
  if (name.length) {
    return name;
  }

  return user.email;
}

const invitationSignupSchema = z.object({
  name: z.string().min(1).max(120),
  password: z.string().min(8).max(128),
  rememberMe: z.boolean().optional(),
});

function appendSetCookies(c: import("hono").Context, result: unknown): void {
  const maybeHeaders = (result as any)?.headers as Headers | undefined;
  if (maybeHeaders && typeof (maybeHeaders as any).getSetCookie === "function") {
    const values = (maybeHeaders as any).getSetCookie() as string[];
    values.forEach((value) => c.header("set-cookie", value, { append: true }));
  }
}

const invitationsRoutes = new Hono<{ Variables: AuthVariables }>();

invitationsRoutes.get("/api/public/invitations/:token", async (c) => {
  try {
    const token = (c.req.param("token") ?? "").trim();
    if (!token) {
      return c.json({ message: "Invitation token is required" }, 400);
    }

    const invitation = await storage.getProjectInvitationByToken(token);
    if (!invitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    if (invitation.status !== "pending") {
      return c.json({ message: "Invitation is no longer valid" }, 400);
    }

    const now = new Date();
    const expiresAt = new Date(invitation.expiresAt);
    if (now > expiresAt) {
      await storage.updateProjectInvitation(invitation.id, { status: "expired" });
      return c.json({ message: "Invitation expired" }, 400);
    }

    const project = await storage.getProject(invitation.projectId);
    const inviter = (await storage.getUser(invitation.invitedBy)) ?? null;

    return c.json({
      email: invitation.email,
      role: invitation.role,
      projectId: invitation.projectId,
      projectName: project?.name ?? "Project",
      expiresAt: invitation.expiresAt,
      invitedBy: inviter ? formatUserDisplayName(inviter) : null,
    });
  } catch (error) {
    console.error("Error loading invitation:", error);
    return c.json({ message: "Failed to load invitation" }, 500);
  }
});

invitationsRoutes.post("/api/public/invitations/:token/signup", async (c) => {
  try {
    const token = (c.req.param("token") ?? "").trim();
    if (!token) {
      return c.json({ message: "Invitation token is required" }, 400);
    }

    const rawBody = await c.req.json().catch(() => ({}));
    const body = invitationSignupSchema.parse(rawBody ?? {});

    const invitation = await storage.getProjectInvitationByToken(token);
    if (!invitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    if (invitation.status !== "pending") {
      return c.json({ message: "Invitation is no longer valid" }, 400);
    }

    const now = new Date();
    const expiresAt = new Date(invitation.expiresAt);
    if (now > expiresAt) {
      await storage.updateProjectInvitation(invitation.id, { status: "expired" });
      return c.json({ message: "Invitation expired" }, 400);
    }

    const existingUser = await storage.getUserByEmail(invitation.email);
    if (existingUser) {
      return c.json(
        { message: "An account with this email already exists. Please sign in instead." },
        409,
      );
    }

    const signUpResult = await auth.api.signUpEmail({
      headers: c.req.raw.headers,
      returnHeaders: true,
      body: {
        name: body.name,
        email: invitation.email,
        password: body.password,
        rememberMe: body.rememberMe ?? true,
      },
    });

    appendSetCookies(c, signUpResult);

    const payload = (signUpResult as any).response ?? signUpResult;
    const createdUser = payload?.user;
    if (!createdUser?.id) {
      throw new Error("Failed to create user from invitation");
    }

    const [firstNameRaw, ...restName] = body.name.trim().split(/\s+/);
    const firstName = firstNameRaw?.trim() ?? "";
    const lastName = restName.join(" ").trim();

    await storage.updateUser(createdUser.id, {
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      name: body.name.trim(),
    });

    try {
      await withEntitlementLock(async () => {
        const collaboratorLimit = await checkCollaboratorLimit();
        if (!collaboratorLimit.allowed) {
          throw new EntitlementLimitError(entitlementMessages.maxCollaborators(collaboratorLimit.limit));
        }
        await storage.createProjectMember({
          projectId: invitation.projectId,
          userId: createdUser.id,
          role: invitation.role,
          scope: invitation.scope,
        });
      });
    } catch (membershipError) {
      // The account was already created above; failing the whole signup here
      // would strand it. Same tradeoff as any other membership failure on
      // this path: the user account exists, they just aren't a project
      // member yet and can be re-invited or added manually.
      console.warn("Failed to create project membership for invitation signup:", membershipError);
    }

    await storage.updateProjectInvitation(invitation.id, { status: "accepted" });

    return c.json({
      success: true,
      projectId: invitation.projectId,
      user: {
        id: createdUser.id,
        email: invitation.email,
        name: body.name.trim(),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ message: "Invalid signup payload" }, 400);
    }
    const message =
      (error as any)?.data?.message ?? (error as Error)?.message ?? "Failed to complete invitation signup";
    console.error("Invitation signup failed:", error);
    return c.json({ message }, 400);
  }
});

invitationsRoutes.post("/api/public/invitations/:token/resend", async (c) => {
  try {
    const token = (c.req.param("token") ?? "").trim();
    if (!token) {
      return c.json({ message: "Invitation token is required" }, 400);
    }

    const invitation = await storage.getProjectInvitationByToken(token);
    if (!invitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    const project = await storage.getProject(invitation.projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const inviter = await storage.getUser(invitation.invitedBy);

    const newToken = randomBytes(32).toString("hex");
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const updated = await storage.updateProjectInvitation(invitation.id, {
      token: newToken,
      expiresAt,
      status: "pending",
    });

    if (project && inviter) {
      await sendProjectInvitationEmail({
        to: updated.email,
        projectName: project.name,
        inviterName: formatUserDisplayName(inviter),
        role: updated.role,
        token: updated.token,
      });
    }

    return c.json({ success: true, expiresAt: updated.expiresAt });
  } catch (error) {
    console.error("Error resending public invitation:", error);
    return c.json({ message: "Failed to resend invitation" }, 500);
  }
});

invitationsRoutes.post("/api/invitations/:token/accept", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const token = c.req.param("token");
    const user = await storage.getUser(userId);

    if (!user?.email) {
      return c.json({ message: "User email required" }, 400);
    }

    const projectInvitation = await storage.getProjectInvitationByToken(token);

    if (projectInvitation) {
      if (projectInvitation.status !== "pending") {
        return c.json({ message: "Invitation already processed" }, 400);
      }

      if (new Date() > new Date(projectInvitation.expiresAt)) {
        await storage.updateProjectInvitation(projectInvitation.id, { status: "expired" });
        return c.json({ message: "Invitation expired" }, 400);
      }

      if (projectInvitation.email.toLowerCase() !== user.email.toLowerCase()) {
        return c.json({ message: "Invitation not for this email address" }, 403);
      }

      const existing = await storage.getProjectMember(projectInvitation.projectId, userId);
      if (existing) {
        await storage.updateProjectInvitation(projectInvitation.id, { status: "accepted" });
        return c.json({ message: "Already a project member" }, 400);
      }

      await withEntitlementLock(async () => {
        const collaboratorLimit = await checkCollaboratorLimit();
        if (!collaboratorLimit.allowed) {
          throw new EntitlementLimitError(entitlementMessages.maxCollaborators(collaboratorLimit.limit));
        }
        await storage.createProjectMember({
          projectId: projectInvitation.projectId,
          userId,
          role: projectInvitation.role,
          scope: projectInvitation.scope,
        });
      });

      await storage.updateProjectInvitation(projectInvitation.id, { status: "accepted" });

      return c.json({
        success: true,
        projectId: projectInvitation.projectId,
        scope: projectInvitation.scope,
        type: "project",
      });
    }

    const addressInvitation = await storage.getAddressInvitationByToken(token);

    if (!addressInvitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    if (addressInvitation.status !== "pending") {
      return c.json({ message: "Invitation already processed" }, 400);
    }

    if (new Date() > new Date(addressInvitation.expiresAt)) {
      await storage.updateAddressInvitation(addressInvitation.id, { status: "expired" });
      return c.json({ message: "Invitation expired" }, 400);
    }

    if (addressInvitation.email.toLowerCase() !== user.email.toLowerCase()) {
      return c.json({ message: "Invitation not for this email address" }, 403);
    }

    const existingAddressMembership = await storage.getAddressMembership(addressInvitation.addressId, userId);
    if (existingAddressMembership) {
      await storage.updateAddressInvitation(addressInvitation.id, { status: "accepted" });
      return c.json({ message: "Already an address member" }, 400);
    }

    // Address membership is a collaborator seat too — it was previously
    // possible to bypass the collaborator cap entirely via this path.
    await withEntitlementLock(async () => {
      const collaboratorLimit = await checkCollaboratorLimit();
      if (!collaboratorLimit.allowed) {
        throw new EntitlementLimitError(entitlementMessages.maxCollaborators(collaboratorLimit.limit));
      }
      await storage.createAddressMembership({
        addressId: addressInvitation.addressId,
        userId,
        role: addressInvitation.role,
        scope: addressInvitation.scope,
      });
    });

    await storage.updateAddressInvitation(addressInvitation.id, { status: "accepted" });

    return c.json({
      success: true,
      addressId: addressInvitation.addressId,
      scope: addressInvitation.scope,
      type: "address",
    });
  } catch (error) {
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error accepting invitation:", error);
    return c.json({ message: "Failed to accept invitation" }, 500);
  }
});

invitationsRoutes.post("/api/invitations/:token/decline", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const token = c.req.param("token");
    const user = await storage.getUser(userId);

    const projectInvitation = await storage.getProjectInvitationByToken(token);
    if (projectInvitation) {
      if (projectInvitation.email.toLowerCase() !== user?.email?.toLowerCase()) {
        return c.json({ message: "Invitation not for this email address" }, 403);
      }

      await storage.updateProjectInvitation(projectInvitation.id, { status: "declined" });
      return c.json({ success: true, type: "project" });
    }

    const addressInvitation = await storage.getAddressInvitationByToken(token);
    if (!addressInvitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    if (addressInvitation.email.toLowerCase() !== user?.email?.toLowerCase()) {
      return c.json({ message: "Invitation not for this email address" }, 403);
    }

    await storage.updateAddressInvitation(addressInvitation.id, { status: "declined" });
    return c.json({ success: true, type: "address" });
  } catch (error) {
    console.error("Error declining invitation:", error);
    return c.json({ message: "Failed to decline invitation" }, 500);
  }
});

// Project member routes (access-controlled by the /api/projects/:projectId/*
// middleware registered in server/http/app.ts)
invitationsRoutes.get("/api/projects/:projectId/members", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.view")) {
      return c.json({ message: "Unauthorized to view members" }, 403);
    }

    const members = await storage.getProjectMembers(projectId);
    return c.json(members);
  } catch (error) {
    console.error("Error fetching members:", error);
    return c.json({ message: "Failed to fetch members" }, 500);
  }
});

invitationsRoutes.patch("/api/projects/:projectId/members/:memberId/role", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");
    const memberId = c.req.param("memberId");
    const body = await c.req.json().catch(() => ({}));
    const { role } = body ?? {};

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.manage")) {
      return c.json({ message: "Unauthorized to change member roles" }, 403);
    }

    assertPredefinedRole(role);

    if (memberId === project.ownerId) {
      return c.json({ message: "Cannot change the project owner role" }, 400);
    }

    if (role === "owner" && !canManageOwnerAssignments(requesterRole)) {
      return c.json({ message: "Only owners can assign the owner role" }, 403);
    }

    const updatedMember = await storage.updateProjectMemberRole(projectId, memberId, role);
    return c.json(updatedMember);
  } catch (error) {
    console.error("Error updating member role:", error);
    return c.json({ message: "Failed to update member role" }, 500);
  }
});

invitationsRoutes.delete("/api/projects/:projectId/members/:memberId", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");
    const memberId = c.req.param("memberId");

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.manage")) {
      return c.json({ message: "Unauthorized to remove members" }, 403);
    }

    if (memberId === project.ownerId) {
      return c.json({ message: "Cannot remove the project owner" }, 400);
    }

    await storage.deleteProjectMember(projectId, memberId);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error removing member:", error);
    return c.json({ message: "Failed to remove member" }, 500);
  }
});

// Project invitation routes
invitationsRoutes.get("/api/projects/:projectId/invitations", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.view")) {
      return c.json({ message: "Unauthorized to view invitations" }, 403);
    }

    const invitations = await storage.getProjectInvitations(projectId);
    return c.json(invitations);
  } catch (error) {
    console.error("Error fetching invitations:", error);
    return c.json({ message: "Failed to fetch invitations" }, 500);
  }
});

invitationsRoutes.post("/api/projects/:projectId/invitations", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");
    const body = await c.req.json().catch(() => ({}));
    const { email, role } = body ?? {};

    if (typeof email !== "string" || email.trim().length === 0) {
      return c.json({ message: "Email is required" }, 400);
    }

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.invite")) {
      return c.json({ message: "Unauthorized to invite members" }, 403);
    }

    const normalizedRole = (role ?? "viewer") as string;
    assertPredefinedRole(normalizedRole);

    if (normalizedRole === "owner" && !canManageOwnerAssignments(requesterRole)) {
      return c.json({ message: "Only owners can assign the owner role" }, 403);
    }

    const collaboratorLimit = await checkCollaboratorLimit();
    if (!collaboratorLimit.allowed) {
      return c.json({ message: entitlementMessages.maxCollaborators(collaboratorLimit.limit) }, 403);
    }

    const token = randomBytes(32).toString("hex");

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const data = insertProjectInvitationSchema.parse({
      projectId,
      email: email.toLowerCase(),
      role: normalizedRole,
      token,
      invitedBy: userId,
      scope: buildProjectScope(projectId),
      expiresAt,
      status: "pending",
    });

    const invitation = await storage.createProjectInvitation(data);
    const inviter = await storage.getUser(userId);
    if (project && inviter) {
      const inviterName = formatUserDisplayName(inviter);
      await sendProjectInvitationEmail({
        to: invitation.email,
        projectName: project.name,
        inviterName,
        role: invitation.role,
        token: invitation.token,
      });
    }

    return c.json(invitation);
  } catch (error) {
    console.error("Error creating invitation:", error);
    return c.json({ message: "Failed to create invitation" }, 400);
  }
});

invitationsRoutes.delete("/api/projects/:projectId/invitations/:invitationId", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");
    const invitationId = c.req.param("invitationId");

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.invite")) {
      return c.json({ message: "Unauthorized to cancel invitations" }, 403);
    }

    await storage.deleteProjectInvitation(invitationId);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error canceling invitation:", error);
    return c.json({ message: "Failed to cancel invitation" }, 500);
  }
});

invitationsRoutes.post("/api/projects/:projectId/invitations/:invitationId/resend", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const projectId = c.req.param("projectId");
    const invitationId = c.req.param("invitationId");

    const project = await storage.getProject(projectId);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const requesterMembership = await storage.getProjectMember(projectId, userId);
    const requesterRole = resolveProjectRole(project, requesterMembership, userId);

    if (!requesterRole || !roleHasPermission(requesterRole, "project.members.invite")) {
      return c.json({ message: "Unauthorized to resend invitations" }, 403);
    }

    const invitation = await storage.getProjectInvitation(invitationId);
    if (!invitation) {
      return c.json({ message: "Invitation not found" }, 404);
    }

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const updated = await storage.updateProjectInvitation(invitationId, {
      token,
      expiresAt,
      status: "pending",
    });

    const inviter = await storage.getUser(userId);
    if (project && inviter) {
      const inviterName = formatUserDisplayName(inviter);
      await sendProjectInvitationEmail({
        to: updated.email,
        projectName: project.name,
        inviterName,
        role: updated.role,
        token: updated.token,
      });
    }

    return c.json(updated);
  } catch (error) {
    console.error("Error resending invitation:", error);
    return c.json({ message: "Failed to resend invitation" }, 500);
  }
});

export default invitationsRoutes;
