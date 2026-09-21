import { canAccessProject } from "./services/project-access";
import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { sendProjectInvitationEmail } from "./email";
import {
  EMAIL_TEMPLATE_KEYS,
  emailTemplateDefaults,
  emailTemplateLabels,
  isEmailTemplateKey,
  renderSampleEmailTemplate,
  type EmailTemplateContentOverride,
} from "./email/templates";
import {
  setupAuth,
  isAuthenticated,
  type AuthenticatedRequest,
  auth,
  markDevFallbackDisabled,
} from "./auth";
import { fromNodeHeaders } from "better-auth/node";
import { randomBytes } from "crypto";
import { 
  insertAddressSchema,
  insertAddressInvitationSchema,
  insertProjectInvitationSchema,
  insertProjectSchema, 
  insertPhaseSchema, 
  insertIdeaSchema,
  insertFeaturedItemSchema,
  insertVoteSchema,
  insertFloorplanRoomSchema,
  insertCostItemSchema,
  insertProjectVisibilitySettingsSchema,
  insertPhaseVisibilityOverrideSchema,
  insertIdeaVisibilityOverrideSchema,
  insertTaskSchema,
  insertTaskRoomSchema,
  insertTaskPhotoSchema,
  insertTaskCostSchema,
  insertTaskVisibilityOverrideSchema,
  upsertEmailTemplateOverrideSchema,
  projects,
  addresses,
  phases,
  ideas,
  tasks,
  users,
  phaseVisibilityOverrides,
  ideaVisibilityOverrides,
  taskVisibilityOverrides,
  publishedVersions,
  type Project,
  type User
} from "@database/schema";
import { databaseAdapter, db } from "./db";
import { isSelfHost, runtimeConfig } from "./config/runtime";
import { constantTimeEqual, hashPassword } from "better-auth/crypto";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import multer from "multer";
import { seedSampleProjectContent } from "./sampleProjectContent";
import { fetchLinkMetadata, linkMetadataErrorMessage } from "./adapters/link-metadata";
import {
  assertPredefinedRole,
  buildAddressScope,
  buildProjectScope,
  canManageOwnerAssignments,
  resolveAddressRole,
  resolveProjectRole,
  roleHasPermission,
} from "./rbac";
import { readAsset, removeManagedAssets, storeUploadedAsset } from "./services/assets";
import {
  checkActiveProjectLimit,
  checkCollaboratorLimit,
  checkItemsPerProjectLimit,
  checkPublicShowcaseLimit,
  checkStorageLimit,
  entitlementMessages,
  getEntitlements,
} from "./entitlements";
import { fieldIsPublic, projectPublicCosts, projectPublicFloorplanRooms, projectPublicItems, projectPublicProject, projectPublicSettings, publicBoolean, snapshotArray, snapshotRecord } from "./services/public-projection";

const serverStartedAt = new Date();
const AUTH_BASE_PATH = process.env.BETTER_AUTH_BASE_PATH ?? "/api/auth";
const invitationSignupSchema = z.object({
  name: z.string().min(1).max(120),
  password: z.string().min(8).max(128),
  rememberMe: z.boolean().optional(),
});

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

const upload = multer({ storage: multer.memoryStorage() });

type AuthRequest = AuthenticatedRequest;

const updateFloorplanRoomSchema = insertFloorplanRoomSchema
  .pick({
    name: true,
    x: true,
    y: true,
    polygon: true,
    color: true,
  })
  .partial();

async function canManageEmailTemplates(userId: string): Promise<boolean> {
  const ownedProjects = await storage.getProjectsByOwnerId(userId);
  return ownedProjects.length > 0;
}

export async function registerRoutes(app: Express): Promise<Server> {
  const authContext = await auth.$context;
  const sessionTokenCookieName = authContext.authCookies.sessionToken.name;

  app.post("/api/auth/sign-out", async (req, res) => {
    const cookieHeader = req.headers.cookie ?? "";
    const hasSessionCookie = cookieHeader
      .split(";")
      .map((part) => part.trim())
      .some((chunk) => chunk.startsWith(`${sessionTokenCookieName}=`));

    if (!hasSessionCookie) {
      markDevFallbackDisabled(res);
      res.json({ success: true });
      return;
    }

    try {
      const result = await auth.api.signOut({
        headers: fromNodeHeaders(
          req.headers as Record<string, string | string[] | undefined>,
        ),
        returnHeaders: true,
      });

      const maybeHeaders = (result as any)?.headers as Headers | undefined;
      if (maybeHeaders && typeof (maybeHeaders as any).getSetCookie === "function") {
        const setCookieValues = (maybeHeaders as any).getSetCookie() as string[];
        setCookieValues.forEach((value) => res.append("set-cookie", value));
      }

      markDevFallbackDisabled(res);

      const payload = (result as any)?.response ?? result;
      if (payload && typeof payload === "object" && "success" in payload) {
        res.json(payload as Record<string, unknown>);
      } else {
        res.json({ success: true });
      }
    } catch (error: any) {
      const message: string | undefined =
        error?.message || error?.cause?.message || error?.data?.message;
      const isMissingSession = Boolean(
        message && message.toLowerCase().includes("failed to get session"),
      );

      if (isMissingSession) {
        markDevFallbackDisabled(res);
        res.json({ success: true, fallback: true });
        return;
      }

      console.error("BetterAuth sign-out failed:", error);
      res.status(error?.status ?? 400).json({
        message: message ?? "Failed to sign out",
      });
    }
  });

  app.post(`${AUTH_BASE_PATH}/sign-up/email`, (_req, res) => {
    res.status(403).json({
      message: "Sign-ups require a valid project invitation.",
    });
  });

  // Lockout recovery escape hatch for commercial tenants: presenting the one
  // configured SYSTEM_BACKUP_TOKEN signs in as this tenant's existing owner
  // account. It can never create a user — it only ever authenticates
  // DEFAULT_USER_ID via BetterAuth's own real sign-in path (a fresh one-time
  // credential is minted for that single call), so there's no custom session
  // format to get wrong and no way to conjure up a new account with it.
  app.post("/api/auth/backup-login", async (req, res) => {
    if (isSelfHost || !runtimeConfig.systemBackupToken) {
      return res.status(404).json({ message: "Not found" });
    }

    const provided = typeof req.body?.token === "string" ? req.body.token : "";
    const configured = runtimeConfig.systemBackupToken;
    const matches =
      provided.length > 0 &&
      constantTimeEqual(Buffer.from(provided, "utf8"), Buffer.from(configured, "utf8"));
    if (!matches) {
      return res.status(401).json({ message: "Invalid backup token" });
    }

    try {
      const ownerId = process.env.DEFAULT_USER_ID ?? "demo-user";
      const owner = await storage.getUser(ownerId);
      if (!owner) {
        return res.status(500).json({ message: "Tenant owner account is not configured" });
      }

      console.warn(`[backup-login] System backup token used to sign in as ${owner.email} (${owner.id}).`);

      const oneTimePassword = randomBytes(32).toString("hex");
      const hashed = await hashPassword(oneTimePassword);
      await storage.upsertCredentialAccount(owner.id, hashed);

      const headers = fromNodeHeaders(req.headers as Record<string, string | string[] | undefined>);
      const signInResult = await auth.api.signInEmail({
        headers,
        returnHeaders: true,
        body: { email: owner.email, password: oneTimePassword, rememberMe: false },
      });

      const maybeHeaders = (signInResult as any)?.headers as Headers | undefined;
      if (maybeHeaders && typeof (maybeHeaders as any).getSetCookie === "function") {
        const setCookieValues = (maybeHeaders as any).getSetCookie() as string[];
        setCookieValues.forEach((value: string) => res.append("set-cookie", value));
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Backup login failed:", error);
      res.status(500).json({ message: "Backup login failed" });
    }
  });

  app.get("/api/public/invitations/:token", async (req, res) => {
    try {
      const token = (req.params.token ?? "").trim();
      if (!token) {
        return res.status(400).json({ message: "Invitation token is required" });
      }

      const invitation = await storage.getProjectInvitationByToken(token);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      if (invitation.status !== "pending") {
        return res.status(400).json({ message: "Invitation is no longer valid" });
      }

      const now = new Date();
      const expiresAt = new Date(invitation.expiresAt);
      if (now > expiresAt) {
        await storage.updateProjectInvitation(invitation.id, { status: "expired" });
        return res.status(400).json({ message: "Invitation expired" });
      }

      const project = await storage.getProject(invitation.projectId);
      const inviter =
        (await storage.getUser(invitation.invitedBy)) ??
        null;

      res.json({
        email: invitation.email,
        role: invitation.role,
        projectId: invitation.projectId,
        projectName: project?.name ?? "Project",
        expiresAt: invitation.expiresAt,
        invitedBy: inviter ? formatUserDisplayName(inviter) : null,
      });
    } catch (error) {
      console.error("Error loading invitation:", error);
      res.status(500).json({ message: "Failed to load invitation" });
    }
  });

  app.post("/api/public/invitations/:token/signup", async (req, res) => {
    try {
      const token = (req.params.token ?? "").trim();
      if (!token) {
        return res.status(400).json({ message: "Invitation token is required" });
      }

      const body = invitationSignupSchema.parse(req.body ?? {});

      const invitation = await storage.getProjectInvitationByToken(token);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      if (invitation.status !== "pending") {
        return res.status(400).json({ message: "Invitation is no longer valid" });
      }

      const now = new Date();
      const expiresAt = new Date(invitation.expiresAt);
      if (now > expiresAt) {
        await storage.updateProjectInvitation(invitation.id, { status: "expired" });
        return res.status(400).json({ message: "Invitation expired" });
      }

      const existingUser = await storage.getUserByEmail(invitation.email);
      if (existingUser) {
        return res.status(409).json({
          message: "An account with this email already exists. Please sign in instead.",
        });
      }

      const headers = fromNodeHeaders(
        req.headers as Record<string, string | string[] | undefined>,
      );

      const signUpResult = await auth.api.signUpEmail({
        headers,
        returnHeaders: true,
        body: {
          name: body.name,
          email: invitation.email,
          password: body.password,
          rememberMe: body.rememberMe ?? true,
        },
      });

      const maybeHeaders = (signUpResult as any)?.headers as Headers | undefined;
      if (maybeHeaders && typeof (maybeHeaders as any).getSetCookie === "function") {
        const setCookieValues = (maybeHeaders as any).getSetCookie() as string[];
        setCookieValues.forEach((value: string) => res.append("set-cookie", value));
      }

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
        await storage.createProjectMember({
          projectId: invitation.projectId,
          userId: createdUser.id,
          role: invitation.role,
          scope: invitation.scope,
        });
      } catch (membershipError) {
        console.warn("Failed to create project membership for invitation signup:", membershipError);
      }

      await storage.updateProjectInvitation(invitation.id, { status: "accepted" });

      res.json({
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
        return res.status(400).json({ message: "Invalid signup payload" });
      }
      const message =
        (error as any)?.data?.message ??
        (error as Error)?.message ??
        "Failed to complete invitation signup";
      console.error("Invitation signup failed:", error);
      res.status(400).json({ message });
    }
  });

  await setupAuth(app);

  // In-app email template editor: lets a project owner customize the copy
  // sent in transactional emails, with a live preview and a reset-to-default.
  // Self-host only — never on commercial, dev build or not.
  if (isSelfHost) {
    app.get("/api/email-templates", isAuthenticated, async (req: AuthRequest, res) => {
      if (!(await canManageEmailTemplates(req.user!.id))) {
        return res.status(403).json({ message: "Only a project owner can manage email templates" });
      }
      const overrides = await storage.getAllEmailTemplateOverrides();
      const overrideByKey = new Map(overrides.map((override) => [override.templateKey, override]));

      const templates = EMAIL_TEMPLATE_KEYS.map((key) => {
        const override = overrideByKey.get(key);
        const defaults = emailTemplateDefaults[key];
        return {
          key,
          label: emailTemplateLabels[key],
          defaults,
          isCustomized: Boolean(override),
          subject: override?.subject ?? defaults.subject,
          heading: override?.heading ?? defaults.heading,
          bodyText: override?.bodyText ?? defaults.bodyText,
          ctaLabel: override?.ctaLabel ?? defaults.ctaLabel,
          updatedAt: override?.updatedAt ?? null,
        };
      });

      res.json({ templates });
    });

    app.get("/api/email-templates/:key/preview", isAuthenticated, async (req: AuthRequest, res) => {
      if (!(await canManageEmailTemplates(req.user!.id))) {
        return res.status(403).json({ message: "Only a project owner can manage email templates" });
      }
      const { key } = req.params;
      if (!isEmailTemplateKey(key)) {
        return res.status(404).json({ message: "Unknown template", available: EMAIL_TEMPLATE_KEYS });
      }

      const variant = req.query.variant === "default" ? "default" : "current";
      let content: EmailTemplateContentOverride = null;
      if (variant === "current") {
        // Prefer the not-yet-saved draft in the querystring so the editor can
        // preview edits before hitting Save.
        const draftSubject = typeof req.query.subject === "string" ? req.query.subject : undefined;
        const draftHeading = typeof req.query.heading === "string" ? req.query.heading : undefined;
        const draftBodyText = typeof req.query.bodyText === "string" ? req.query.bodyText : undefined;
        const draftCtaLabel = typeof req.query.ctaLabel === "string" ? req.query.ctaLabel : undefined;
        if (draftSubject || draftHeading || draftBodyText || draftCtaLabel) {
          content = { subject: draftSubject, heading: draftHeading, bodyText: draftBodyText, ctaLabel: draftCtaLabel };
        } else {
          const override = await storage.getEmailTemplateOverride(key);
          content = override ?? null;
        }
      }

      const rendered = await renderSampleEmailTemplate(key, content);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.send(rendered.html);
    });

    app.put("/api/email-templates/:key", isAuthenticated, async (req: AuthRequest, res) => {
      if (!(await canManageEmailTemplates(req.user!.id))) {
        return res.status(403).json({ message: "Only a project owner can manage email templates" });
      }
      const { key } = req.params;
      if (!isEmailTemplateKey(key)) {
        return res.status(404).json({ message: "Unknown template", available: EMAIL_TEMPLATE_KEYS });
      }
      try {
        const data = upsertEmailTemplateOverrideSchema.parse(req.body);
        const override = await storage.upsertEmailTemplateOverride(key, data, req.user!.id);
        res.json(override);
      } catch (error) {
        console.error("Error saving email template override:", error);
        res.status(400).json({ message: "Failed to save email template" });
      }
    });

    app.delete("/api/email-templates/:key", isAuthenticated, async (req: AuthRequest, res) => {
      if (!(await canManageEmailTemplates(req.user!.id))) {
        return res.status(403).json({ message: "Only a project owner can manage email templates" });
      }
      const { key } = req.params;
      if (!isEmailTemplateKey(key)) {
        return res.status(404).json({ message: "Unknown template", available: EMAIL_TEMPLATE_KEYS });
      }
      await storage.deleteEmailTemplateOverride(key);
      res.json({ success: true, defaults: emailTemplateDefaults[key] });
    });
  }

  app.use("/api/projects/:projectId", isAuthenticated, async (req: AuthRequest, res, next) => {
    try {
      if (!await canAccessProject(req.params.projectId, req.user!.claims.sub, !["GET", "HEAD"].includes(req.method))) {
        return res.status(403).json({ message: "Project access denied" });
      }
      next();
    } catch (error) { next(error); }
  });


  app.get("/api/session/status", async (req, res) => {
    const authReq = req as AuthRequest;
    const features = {
      emailTemplates: isSelfHost,
      billing: !isSelfHost,
      billingUrl: runtimeConfig.billingPortalUrl,
    };
    if (!authReq.user) {
      res.json({ authenticated: false, features });
      return;
    }

    res.json({
      authenticated: true,
      user: {
        id: authReq.user.id,
        email: authReq.user.email,
        name: authReq.user.name,
        tenantId: authReq.user.tenantId,
      },
      session: authReq.session ?? null,
      features,
    });
  });

  app.get("/api/status/health", async (_req, res) => {
    try {
      await databaseAdapter.healthCheck();

      res.json({
        status: "ok",
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor((Date.now() - serverStartedAt.getTime()) / 1000),
        checks: {
          database: { status: "ok" },
        },
      });
    } catch (error) {
      console.error("Health check failed:", error);
      const message =
        error instanceof Error ? error.message : "Unable to reach backing services";
      res.status(503).json({
        status: "error",
        message,
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.post("/api/navigation-reports", isAuthenticated, async (req: AuthRequest, res) => {
    const schema = z.object({
      path: z.string().min(1, "Missing source path"),
      destination: z.string().min(1, "Missing intended destination").optional(),
      note: z.string().max(2000).optional(),
      email: z.string().email().optional(),
    });

    try {
      const payload = schema.parse(req.body ?? {});

      console.info("Navigation issue reported", {
        reporterId: req.user?.id ?? req.user?.claims?.sub ?? "unknown",
        ...payload,
      });

      res.status(202).json({ status: "received" });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid report payload" });
        return;
      }
      console.error("Failed to capture navigation issue:", error);
      res.status(500).json({ message: "Failed to capture report" });
    }
  });

  app.get("/assets/*", async (req, res) => {
    const params = req.params as Record<string, string | undefined>;
    const key = (params["0"] ?? "").replace(/^\/+/, "");

    if (!key) {
      res.status(404).end();
      return;
    }

    try {
      const object = await readAsset(key);
      if (!object) {
        res.status(404).end();
        return;
      }

      if (object.contentType) {
        res.setHeader("Content-Type", object.contentType);
      }
      if (object.contentLength !== undefined) {
        res.setHeader("Content-Length", object.contentLength.toString());
      }
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

      object.body.on("error", (error) => {
        console.error("Error streaming object:", error);
        res.destroy(error);
      });
      object.body.pipe(res);
    } catch (error) {
      console.error("Error fetching object from storage:", error, { key });
      res.status(500).end();
    }
  });

  // Auth routes
  app.get('/api/auth/user', isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      let user = await storage.getUser(userId);

      if (!user) {
        const incoming = req.user;
        if (!incoming) {
          return res.status(404).json({ message: "User not found" });
        }

        const displayName = incoming.name?.trim() || incoming.email;
        const [firstFromName, ...restFromName] = displayName.split(/\s+/);
        const derivedFirstName = incoming.firstName?.trim() || firstFromName || displayName;
        const derivedLastNameValue = incoming.lastName?.trim() || restFromName.join(" ").trim();

        user = await storage.upsertUser({
          id: incoming.id,
          email: incoming.email,
          firstName: derivedFirstName,
          lastName: derivedLastNameValue?.length ? derivedLastNameValue : undefined,
          name: displayName,
          emailVerified: incoming.emailVerified ?? false,
          profileImageUrl: incoming.profileImageUrl ?? undefined,
        });
      }

      // Create default address if user has no addresses
      const addresses = await storage.getAddressesByUserId(userId);
      if (addresses.length === 0) {
        const newAddress = await storage.createAddress({
          userId,
          name: "Default Address",
          street: "123 Main St",
          city: "City",
          state: "State",
          zipCode: "00000",
          country: "United States",
          isDefault: true,
          isPublic: false,
        });

        // Create default project for this address
        const newProject = await storage.createProject({
          addressId: newAddress.id,
          name: "Ice House Renovation",
          description: "Transform a historic ice house into a modern home",
          ownerId: userId,
        });

        await seedSampleProjectContent({
          db,
          projectId: newProject.id,
          addressId: newAddress.id,
          ownerUserId: userId,
        });
      }
      
      res.json(user);
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  app.patch('/api/auth/user', isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const user = await storage.updateUser(userId, req.body);
      res.json(user);
    } catch (error) {
      console.error("Error updating user:", error);
      res.status(500).json({ message: "Failed to update user" });
    }
  });

  // Address routes
  app.get("/api/addresses", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const addresses = await storage.getAddressesByUserId(userId);
      res.json(addresses);
    } catch (error) {
      console.error("Error fetching addresses:", error);
      res.status(500).json({ message: "Failed to fetch addresses" });
    }
  });

  app.post("/api/addresses", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const data = insertAddressSchema.parse({ ...req.body, userId });
      const address = await storage.createAddress(data);
      res.json(address);
    } catch (error) {
      console.error("Error creating address:", error);
      res.status(400).json({ message: "Failed to create address" });
    }
  });

  app.patch("/api/addresses/:id", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const address = await storage.getAddress(req.params.id);
      
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }
      
      if (address.userId !== userId) {
        return res.status(403).json({ message: "Unauthorized to update this address" });
      }
      
      const updateData = insertAddressSchema.partial().omit({ userId: true }).parse(req.body);
      const updatedAddress = await storage.updateAddress(req.params.id, updateData);
      res.json(updatedAddress);
    } catch (error) {
      console.error("Error updating address:", error);
      res.status(400).json({ message: "Failed to update address" });
    }
  });

  app.delete("/api/addresses/:id", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const address = await storage.getAddress(req.params.id);
      
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }
      
      if (address.userId !== userId) {
        return res.status(403).json({ message: "Unauthorized to delete this address" });
      }
      
      await storage.deleteAddress(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting address:", error);
      res.status(500).json({ message: "Failed to delete address" });
    }
  });

  app.post("/api/addresses/:id/set-default", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const address = await storage.getAddress(req.params.id);
      
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }
      
      if (address.userId !== userId) {
        return res.status(403).json({ message: "Unauthorized to modify this address" });
      }
      
      await storage.setDefaultAddress(userId, req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error setting default address:", error);
      res.status(500).json({ message: "Failed to set default address" });
    }
  });

  app.get("/api/addresses/:addressId/floorplans", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const { addressId } = req.params;
      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const assets = await storage.getFloorplanAssetsByAddress(addressId);
      res.json(assets);
    } catch (error) {
      console.error("Error fetching floorplan assets:", error);
      res.status(500).json({ message: "Failed to fetch floorplan assets" });
    }
  });

  // Product/link metadata preview. Fetching stays behind the adapter boundary.
  app.post("/api/scrape-url", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const { url } = req.body;
      if (typeof url !== "string" || !url.trim()) return res.status(400).json({ message: "URL is required" });
      const metadata = await fetchLinkMetadata(url);
      res.json({ ...metadata, imageUrl: metadata.imageUrl ?? "" });
    } catch (error: any) {
      console.warn("Product metadata unavailable:", linkMetadataErrorMessage(error));
      res.status(422).json({ message: linkMetadataErrorMessage(error) });
    }
  });

  // Address membership routes
  app.get("/api/addresses/:addressId/memberships", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId } = req.params;

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.view")) {
        return res.status(403).json({ message: "Unauthorized to view memberships" });
      }

      const memberships = await storage.getAddressMemberships(addressId);
      res.json(memberships);
    } catch (error) {
      console.error("Error fetching address memberships:", error);
      res.status(500).json({ message: "Failed to fetch address memberships" });
    }
  });

  app.post("/api/addresses/:addressId/memberships", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId } = req.params;
      
      // Validate request body
      const schema = z.object({
        userId: z.string().min(1),
        role: z.enum(['owner', 'manager', 'collaborator', 'viewer']).default('viewer'),
      });
      const validatedData = schema.parse(req.body);

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.manage")) {
        return res.status(403).json({ message: "Unauthorized to add members" });
      }

      assertPredefinedRole(validatedData.role);

      if (validatedData.role === 'owner' && !canManageOwnerAssignments(requesterRole)) {
        return res.status(403).json({ message: "Only owners can assign the owner role" });
      }

      const membership = await storage.createAddressMembership({
        addressId,
        userId: validatedData.userId,
        role: validatedData.role,
        scope: buildAddressScope(addressId),
      });
      res.json(membership);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid request data", errors: error.errors });
      }
      console.error("Error creating address membership:", error);
      res.status(400).json({ message: "Failed to create address membership" });
    }
  });

  app.patch("/api/addresses/:addressId/memberships/:memberId/role", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId, memberId } = req.params;
      
      // Validate request body
      const schema = z.object({
        role: z.enum(['owner', 'manager', 'collaborator', 'viewer']),
      });
      const validatedData = schema.parse(req.body);
      
      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.manage")) {
        return res.status(403).json({ message: "Unauthorized to change member roles" });
      }

      assertPredefinedRole(validatedData.role);

      if (memberId === address.userId) {
        return res.status(400).json({ message: "Cannot change the owner role" });
      }

      if (validatedData.role === 'owner' && !canManageOwnerAssignments(requesterRole)) {
        return res.status(403).json({ message: "Only owners can assign the owner role" });
      }

      const membership = await storage.updateAddressMembershipRole(addressId, memberId, validatedData.role);
      res.json(membership);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid request data", errors: error.errors });
      }
      console.error("Error updating address membership role:", error);
      res.status(400).json({ message: "Failed to update address membership role" });
    }
  });

  app.delete("/api/addresses/:addressId/memberships/:memberId", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId, memberId } = req.params;

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.manage")) {
        return res.status(403).json({ message: "Unauthorized to remove members" });
      }

      if (memberId === address.userId) {
        return res.status(400).json({ message: "Cannot remove the address owner" });
      }

      await storage.deleteAddressMembership(addressId, memberId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting address membership:", error);
      res.status(500).json({ message: "Failed to delete address membership" });
    }
  });

  // Address invitation routes
  app.get("/api/addresses/:addressId/invitations", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId } = req.params;

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.view")) {
        return res.status(403).json({ message: "Unauthorized to view invitations" });
      }

      const invitations = await storage.getAddressInvitations(addressId);
      res.json(invitations);
    } catch (error) {
      console.error("Error fetching address invitations:", error);
      res.status(500).json({ message: "Failed to fetch address invitations" });
    }
  });

  app.post("/api/addresses/:addressId/invitations", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId } = req.params;
      const { email, role } = req.body;

      if (typeof email !== 'string' || email.trim().length === 0) {
        return res.status(400).json({ message: "Email is required" });
      }

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.invite")) {
        return res.status(403).json({ message: "Unauthorized to invite members" });
      }

      const normalizedRole = (role ?? 'viewer') as string;
      assertPredefinedRole(normalizedRole);

      if (normalizedRole === 'owner' && !canManageOwnerAssignments(requesterRole)) {
        return res.status(403).json({ message: "Only owners can assign the owner role" });
      }

      const token = randomBytes(32).toString('hex');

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
        status: 'pending',
      });

      const invitation = await storage.createAddressInvitation(data);
      res.json(invitation);
    } catch (error) {
      console.error("Error creating address invitation:", error);
      res.status(400).json({ message: "Failed to create address invitation" });
    }
  });

  app.delete("/api/addresses/:addressId/invitations/:invitationId", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId, invitationId } = req.params;

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.invite")) {
        return res.status(403).json({ message: "Unauthorized to cancel invitations" });
      }

      await storage.deleteAddressInvitation(invitationId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error canceling address invitation:", error);
      res.status(500).json({ message: "Failed to cancel address invitation" });
    }
  });

  app.post("/api/addresses/:addressId/invitations/:invitationId/resend", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { addressId, invitationId } = req.params;

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const requesterMembership = await storage.getAddressMembership(addressId, userId);
      const requesterRole = resolveAddressRole(address, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "address.members.invite")) {
        return res.status(403).json({ message: "Unauthorized to resend invitations" });
      }

      const invitation = await storage.getAddressInvitation(invitationId);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      const updated = await storage.updateAddressInvitation(invitationId, {
        token,
        expiresAt,
        status: 'pending',
      });

      res.json(updated);
    } catch (error) {
      console.error("Error resending address invitation:", error);
      res.status(500).json({ message: "Failed to resend address invitation" });
    }
  });

  // Project member routes
  app.get("/api/projects/:projectId/members", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId } = req.params;

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.view")) {
        return res.status(403).json({ message: "Unauthorized to view members" });
      }

      const members = await storage.getProjectMembers(projectId);
      res.json(members);
    } catch (error) {
      console.error("Error fetching members:", error);
      res.status(500).json({ message: "Failed to fetch members" });
    }
  });

  app.patch("/api/projects/:projectId/members/:memberId/role", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId, memberId } = req.params;
      const { role } = req.body;

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.manage")) {
        return res.status(403).json({ message: "Unauthorized to change member roles" });
      }

      assertPredefinedRole(role);

      if (memberId === project.ownerId) {
        return res.status(400).json({ message: "Cannot change the project owner role" });
      }

      if (role === 'owner' && !canManageOwnerAssignments(requesterRole)) {
        return res.status(403).json({ message: "Only owners can assign the owner role" });
      }

      const updatedMember = await storage.updateProjectMemberRole(projectId, memberId, role);
      res.json(updatedMember);
    } catch (error) {
      console.error("Error updating member role:", error);
      res.status(500).json({ message: "Failed to update member role" });
    }
  });

  app.delete("/api/projects/:projectId/members/:memberId", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId, memberId } = req.params;

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.manage")) {
        return res.status(403).json({ message: "Unauthorized to remove members" });
      }

      if (memberId === project.ownerId) {
        return res.status(400).json({ message: "Cannot remove the project owner" });
      }

      await storage.deleteProjectMember(projectId, memberId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error removing member:", error);
      res.status(500).json({ message: "Failed to remove member" });
    }
  });

  // Project invitation routes
  app.get("/api/projects/:projectId/invitations", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId } = req.params;

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.view")) {
        return res.status(403).json({ message: "Unauthorized to view invitations" });
      }

      const invitations = await storage.getProjectInvitations(projectId);
      res.json(invitations);
    } catch (error) {
      console.error("Error fetching invitations:", error);
      res.status(500).json({ message: "Failed to fetch invitations" });
    }
  });

  app.post("/api/projects/:projectId/invitations", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId } = req.params;
      const { email, role } = req.body;

      if (typeof email !== 'string' || email.trim().length === 0) {
        return res.status(400).json({ message: "Email is required" });
      }

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.invite")) {
        return res.status(403).json({ message: "Unauthorized to invite members" });
      }

      const normalizedRole = (role ?? 'viewer') as string;
      assertPredefinedRole(normalizedRole);

      if (normalizedRole === 'owner' && !canManageOwnerAssignments(requesterRole)) {
        return res.status(403).json({ message: "Only owners can assign the owner role" });
      }

      const collaboratorLimit = await checkCollaboratorLimit();
      if (!collaboratorLimit.allowed) {
        return res.status(403).json({ message: entitlementMessages.maxCollaborators(collaboratorLimit.limit) });
      }

      const token = randomBytes(32).toString('hex');

      // Set expiration to 7 days from now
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
        status: 'pending'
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
      
      res.json(invitation);
    } catch (error) {
      console.error("Error creating invitation:", error);
      res.status(400).json({ message: "Failed to create invitation" });
    }
  });

  app.post("/api/invitations/:token/accept", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { token } = req.params;
      const user = await storage.getUser(userId);
      
      if (!user?.email) {
        return res.status(400).json({ message: "User email required" });
      }
      
      const projectInvitation = await storage.getProjectInvitationByToken(token);

      if (projectInvitation) {
        if (projectInvitation.status !== 'pending') {
          return res.status(400).json({ message: "Invitation already processed" });
        }

        if (new Date() > new Date(projectInvitation.expiresAt)) {
          await storage.updateProjectInvitation(projectInvitation.id, { status: 'expired' });
          return res.status(400).json({ message: "Invitation expired" });
        }

        if (projectInvitation.email.toLowerCase() !== user.email.toLowerCase()) {
          return res.status(403).json({ message: "Invitation not for this email address" });
        }

        const existing = await storage.getProjectMember(projectInvitation.projectId, userId);
        if (existing) {
          await storage.updateProjectInvitation(projectInvitation.id, { status: 'accepted' });
          return res.status(400).json({ message: "Already a project member" });
        }

        const collaboratorLimit = await checkCollaboratorLimit();
        if (!collaboratorLimit.allowed) {
          return res.status(403).json({ message: entitlementMessages.maxCollaborators(collaboratorLimit.limit) });
        }

        await storage.createProjectMember({
          projectId: projectInvitation.projectId,
          userId,
          role: projectInvitation.role,
          scope: projectInvitation.scope,
        });

        await storage.updateProjectInvitation(projectInvitation.id, { status: 'accepted' });

        return res.json({
          success: true,
          projectId: projectInvitation.projectId,
          scope: projectInvitation.scope,
          type: 'project',
        });
      }

      const addressInvitation = await storage.getAddressInvitationByToken(token);

      if (!addressInvitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      if (addressInvitation.status !== 'pending') {
        return res.status(400).json({ message: "Invitation already processed" });
      }

      if (new Date() > new Date(addressInvitation.expiresAt)) {
        await storage.updateAddressInvitation(addressInvitation.id, { status: 'expired' });
        return res.status(400).json({ message: "Invitation expired" });
      }

      if (addressInvitation.email.toLowerCase() !== user.email.toLowerCase()) {
        return res.status(403).json({ message: "Invitation not for this email address" });
      }

      const existingAddressMembership = await storage.getAddressMembership(addressInvitation.addressId, userId);
      if (existingAddressMembership) {
        await storage.updateAddressInvitation(addressInvitation.id, { status: 'accepted' });
        return res.status(400).json({ message: "Already an address member" });
      }

      await storage.createAddressMembership({
        addressId: addressInvitation.addressId,
        userId,
        role: addressInvitation.role,
        scope: addressInvitation.scope,
      });

      await storage.updateAddressInvitation(addressInvitation.id, { status: 'accepted' });

      res.json({
        success: true,
        addressId: addressInvitation.addressId,
        scope: addressInvitation.scope,
        type: 'address',
      });
    } catch (error) {
      console.error("Error accepting invitation:", error);
      res.status(500).json({ message: "Failed to accept invitation" });
    }
  });

  app.post("/api/public/invitations/:token/resend", async (req, res) => {
    try {
      const token = (req.params.token ?? "").trim();
      if (!token) {
        return res.status(400).json({ message: "Invitation token is required" });
      }

      const invitation = await storage.getProjectInvitationByToken(token);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      const project = await storage.getProject(invitation.projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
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

      res.json({
        success: true,
        expiresAt: updated.expiresAt,
      });
    } catch (error) {
      console.error("Error resending public invitation:", error);
      res.status(500).json({ message: "Failed to resend invitation" });
    }
  });

  app.post("/api/invitations/:token/decline", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { token } = req.params;
      const user = await storage.getUser(userId);

      const projectInvitation = await storage.getProjectInvitationByToken(token);
      if (projectInvitation) {
        if (projectInvitation.email.toLowerCase() !== user?.email?.toLowerCase()) {
          return res.status(403).json({ message: "Invitation not for this email address" });
        }

        await storage.updateProjectInvitation(projectInvitation.id, { status: 'declined' });
        return res.json({ success: true, type: 'project' });
      }

      const addressInvitation = await storage.getAddressInvitationByToken(token);
      if (!addressInvitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      if (addressInvitation.email.toLowerCase() !== user?.email?.toLowerCase()) {
        return res.status(403).json({ message: "Invitation not for this email address" });
      }

      await storage.updateAddressInvitation(addressInvitation.id, { status: 'declined' });
      res.json({ success: true, type: 'address' });
    } catch (error) {
      console.error("Error declining invitation:", error);
      res.status(500).json({ message: "Failed to decline invitation" });
    }
  });

  app.delete("/api/projects/:projectId/invitations/:invitationId", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId, invitationId } = req.params;

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.invite")) {
        return res.status(403).json({ message: "Unauthorized to cancel invitations" });
      }

      await storage.deleteProjectInvitation(invitationId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error canceling invitation:", error);
      res.status(500).json({ message: "Failed to cancel invitation" });
    }
  });

  app.post("/api/projects/:projectId/invitations/:invitationId/resend", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const { projectId, invitationId } = req.params;

      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const requesterMembership = await storage.getProjectMember(projectId, userId);
      const requesterRole = resolveProjectRole(project, requesterMembership, userId);

      if (!requesterRole || !roleHasPermission(requesterRole, "project.members.invite")) {
        return res.status(403).json({ message: "Unauthorized to resend invitations" });
      }

      const invitation = await storage.getProjectInvitation(invitationId);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }

      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      const updated = await storage.updateProjectInvitation(invitationId, {
        token,
        expiresAt,
        status: 'pending'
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
      
      res.json(updated);
    } catch (error) {
      console.error("Error resending invitation:", error);
      res.status(500).json({ message: "Failed to resend invitation" });
    }
  });

  // Project routes
  app.get("/api/projects", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const addressId = req.query.addressId as string | undefined;
      
      let projects: Project[];
      
      if (addressId) {
        // Get projects for specific address
        projects = await storage.getProjectsByAddressId(addressId);
      } else {
        // Get all projects user has access to across all addresses
        projects = await storage.getAllUserProjects(userId);
      }
      
      res.json(projects);
    } catch (error) {
      console.error("Error fetching projects:", error);
      res.status(500).json({ message: "Failed to fetch projects" });
    }
  });

  app.get("/api/projects/:id", isAuthenticated, async (req: AuthenticatedRequest, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }
      res.json(project);
    } catch (error) {
      console.error("Error fetching project:", error);
      res.status(500).json({ message: "Failed to fetch project" });
    }
  });

  app.post("/api/projects", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const projectLimit = await checkActiveProjectLimit();
      if (!projectLimit.allowed) {
        return res.status(403).json({ message: entitlementMessages.maxActiveProjects(projectLimit.limit) });
      }
      const userId = req.user!.claims.sub;
      const data = insertProjectSchema.parse({ ...req.body, ownerId: userId });
      const project = await storage.createProject(data);
      res.json(project);
    } catch (error) {
      console.error("Error creating project:", error);
      res.status(400).json({ message: "Failed to create project" });
    }
  });

  app.patch("/api/projects/:id", isAuthenticated, async (req: AuthenticatedRequest, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const {
        floorplanScope,
        setAsAddressDefault,
        floorplanUrl,
        useAddressFloorplan,
        ...projectUpdates
      } = req.body as Record<string, unknown>;

      const updates: Record<string, unknown> = { ...projectUpdates };
      delete updates.ownerId;
      delete updates.addressId;
      delete updates.id;
      for (const key of ["estimatedBudget", "actualBudget"]) {
        if (updates[key] !== undefined) updates[key] = z.union([z.null(), z.string().regex(/^\d{1,10}(\.\d{1,2})?$/)]).parse(updates[key]);
      }
      if (updates.showcaseCopy !== undefined) {
        updates.showcaseCopy = z.object(Object.fromEntries(["overviewTitle", "overviewDescription", "timelineTitle", "timelineDescription", "currentProgressTitle", "currentProgressDescription", "ideasTitle", "ideasDescription"].map(key => [key, z.string().max(10000).optional()]))).strict().parse(updates.showcaseCopy);
      }

      if (updates.isPublic === true && !project.isPublic) {
        const showcaseLimit = await checkPublicShowcaseLimit();
        if (!showcaseLimit.allowed) {
          return res.status(403).json({ message: entitlementMessages.maxPublicShowcases(showcaseLimit.limit) });
        }
      }

      let addressFloorplanUrlToApply: string | null = null;

      if (typeof floorplanScope === "string" && typeof floorplanUrl === "string") {
        if (floorplanScope === "project") {
          updates.floorplanUrl = floorplanUrl;
          updates.useAddressFloorplan = false;
        } else if (floorplanScope === "address") {
          updates.useAddressFloorplan = true;
          addressFloorplanUrlToApply = floorplanUrl;
        }
      } else {
        if (typeof floorplanUrl === "string") {
          updates.floorplanUrl = floorplanUrl;
        }
        if (floorplanUrl === null) {
          updates.floorplanUrl = null;
        }
      }

      if (typeof useAddressFloorplan === "boolean") {
        updates.useAddressFloorplan = useAddressFloorplan;
      }

      if (setAsAddressDefault && typeof floorplanUrl === "string") {
        addressFloorplanUrlToApply = floorplanUrl;
      }

      const updatedProject = await storage.updateProject(req.params.id, updates);

      if (addressFloorplanUrlToApply !== null) {
        await storage.updateAddress(project.addressId, { floorplanUrl: addressFloorplanUrlToApply });
      }

      res.json(updatedProject);
    } catch (error) {
      console.error("Error updating project:", error);
      res.status(400).json({ message: "Failed to update project" });
    }
  });

  app.post("/api/projects/:id/set-default", isAuthenticated, async (req: AuthenticatedRequest, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const userId = req.user!.claims.sub;
      if (project.ownerId !== userId) {
        return res.status(403).json({ message: "Unauthorized to update this project" });
      }

      await storage.setDefaultProject(project.addressId, project.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error setting default project:", error);
      res.status(400).json({ message: "Failed to set default project" });
    }
  });

  app.delete("/api/projects/:id", isAuthenticated, async (req: AuthenticatedRequest, res) => {
    try {
      await storage.deleteProject(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting project:", error);
      res.status(400).json({ message: "Failed to delete project" });
    }
  });

  app.patch("/api/projects/:id/visibility", isAuthenticated, async (req, res) => {
    try {
      const { isPublic } = req.body;
      const project = await storage.updateProject(req.params.id, { isPublic });
      res.json(project);
    } catch (error) {
      console.error("Error updating project visibility:", error);
      res.status(400).json({ message: "Failed to update project visibility" });
    }
  });

  // Visibility settings routes
  app.get("/api/projects/:projectId/visibility-settings", isAuthenticated, async (req, res) => {
    try {
      const settings = await storage.getVisibilitySettings(req.params.projectId);
      if (!settings) {
        const defaultSettings = {
          projectId: req.params.projectId,
          defaultNewItemsPublic: false,
          showPricesPublic: true,
          showProgressPublic: true,
          showDatesPublic: true,
          showPhasesPublic: true,
          showTasksPublic: true,
          showIdeasPublic: true,
          showVendorsPublic: false,
          showCostItemsPublic: false,
          showFloorplanPublic: true,
          showFooterPublic: true,
          heroDisplayMode: "static",
          footerContactEmail: null,
          footerInstagramUrl: null,
          footerPinterestUrl: null,
        };
        return res.json(defaultSettings);
      }
      res.json(settings);
    } catch (error) {
      console.error("Error fetching visibility settings:", error);
      res.status(500).json({ message: "Failed to fetch visibility settings" });
    }
  });

  app.put("/api/projects/:projectId/visibility-settings", isAuthenticated, async (req, res) => {
    try {
      const current = await storage.getVisibilitySettings(req.params.projectId);
      const data = insertProjectVisibilitySettingsSchema.parse({
        ...(current ?? {}),
        projectId: req.params.projectId,
        ...req.body,
      });
      const settings = await storage.upsertVisibilitySettings(data);
      res.json(settings);
    } catch (error) {
      console.error("Error updating visibility settings:", error);
      res.status(400).json({ message: "Failed to update visibility settings" });
    }
  });

  app.get("/api/showcase/:projectId/visibility-settings", async (req, res) => {
    try {
      const [latest] = await (db as any).select({ visibilitySettings: publishedVersions.visibilitySettings })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(eq(publishedVersions.projectId, req.params.projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
        .limit(1);
      res.json(projectPublicSettings(latest?.visibilitySettings));
    } catch (error) {
      console.error("Error fetching public showcase settings:", error);
      res.status(500).json({ message: "Failed to fetch showcase settings" });
    }
  });

  app.get("/api/showcase/:projectId/vendors", async (req, res) => {
    try {
      const [latest] = await (db as any).select({ visibilitySettings: publishedVersions.visibilitySettings })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(eq(publishedVersions.projectId, req.params.projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
        .limit(1);
      const settings = projectPublicSettings(latest?.visibilitySettings);
      if (settings.showVendorsPublic !== true) return res.json([]);
      const vendors = await storage.getVendorsByProjectId(req.params.projectId);
      return res.json(vendors.map(({ id, businessName, contactName, email, phone, website, logoUrl, description }) => ({ id, businessName, contactName, email, phone, website, logoUrl, description })));
    } catch (error) {
      console.error("Error fetching public vendors:", error);
      return res.status(500).json({ message: "Failed to fetch public vendors" });
    }
  });

  // Phase visibility override routes
  app.get("/api/phases/:phaseId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      const override = await storage.getPhaseVisibilityOverride(req.params.phaseId);
      res.json(override || null);
    } catch (error) {
      console.error("Error fetching phase visibility override:", error);
      res.status(500).json({ message: "Failed to fetch visibility override" });
    }
  });

  app.put("/api/phases/:phaseId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      const data = insertPhaseVisibilityOverrideSchema.parse({
        phaseId: req.params.phaseId,
        ...req.body,
      });
      const override = await storage.upsertPhaseVisibilityOverride(data);
      res.json(override);
    } catch (error) {
      console.error("Error updating phase visibility override:", error);
      res.status(400).json({ message: "Failed to update visibility override" });
    }
  });

  app.delete("/api/phases/:phaseId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      await storage.deletePhaseVisibilityOverride(req.params.phaseId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting phase visibility override:", error);
      res.status(500).json({ message: "Failed to delete visibility override" });
    }
  });

  // Idea visibility override routes
  app.get("/api/ideas/:ideaId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      const override = await storage.getIdeaVisibilityOverride(req.params.ideaId);
      res.json(override || null);
    } catch (error) {
      console.error("Error fetching idea visibility override:", error);
      res.status(500).json({ message: "Failed to fetch visibility override" });
    }
  });

  app.put("/api/ideas/:ideaId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      const data = insertIdeaVisibilityOverrideSchema.parse({
        ideaId: req.params.ideaId,
        ...req.body,
      });
      const override = await storage.upsertIdeaVisibilityOverride(data);
      res.json(override);
    } catch (error) {
      console.error("Error updating idea visibility override:", error);
      res.status(400).json({ message: "Failed to update visibility override" });
    }
  });

  app.delete("/api/ideas/:ideaId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      await storage.deleteIdeaVisibilityOverride(req.params.ideaId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting idea visibility override:", error);
      res.status(500).json({ message: "Failed to delete visibility override" });
    }
  });

  app.get("/api/tasks/:taskId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      res.json(await storage.getTaskVisibilityOverride(req.params.taskId) ?? null);
    } catch (error) {
      console.error("Error fetching task visibility override:", error);
      res.status(500).json({ message: "Failed to fetch visibility override" });
    }
  });

  app.put("/api/tasks/:taskId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      const data = insertTaskVisibilityOverrideSchema.parse({ taskId: req.params.taskId, ...req.body });
      res.json(await storage.upsertTaskVisibilityOverride(data));
    } catch (error) {
      console.error("Error updating task visibility override:", error);
      res.status(400).json({ message: "Failed to update visibility override" });
    }
  });

  app.delete("/api/tasks/:taskId/visibility-override", isAuthenticated, async (req, res) => {
    try {
      await storage.deleteTaskVisibilityOverride(req.params.taskId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting task visibility override:", error);
      res.status(500).json({ message: "Failed to delete visibility override" });
    }
  });

  // Batch routes to get all overrides for a project
  app.get("/api/projects/:projectId/phase-visibility-overrides", isAuthenticated, async (req, res) => {
    try {
      const overrides = await (db as any).select().from(phaseVisibilityOverrides).innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id)).where(eq(phases.projectId, req.params.projectId));
      res.json(overrides.map((o: any) => o.phase_visibility_overrides));
    } catch (error) {
      console.error("Error fetching phase visibility overrides:", error);
      res.status(500).json({ message: "Failed to fetch phase visibility overrides" });
    }
  });

  app.get("/api/projects/:projectId/idea-visibility-overrides", isAuthenticated, async (req, res) => {
    try {
      const overrides = await (db as any).select().from(ideaVisibilityOverrides).innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id)).where(eq(ideas.projectId, req.params.projectId));
      res.json(overrides.map((o: any) => o.idea_visibility_overrides));
    } catch (error) {
      console.error("Error fetching idea visibility overrides:", error);
      res.status(500).json({ message: "Failed to fetch idea visibility overrides" });
    }
  });

  app.get("/api/projects/:projectId/task-visibility-overrides", isAuthenticated, async (req, res) => {
    try {
      const overrides = await (db as any).select().from(taskVisibilityOverrides).innerJoin(tasks, eq(taskVisibilityOverrides.taskId, tasks.id)).where(eq(tasks.projectId, req.params.projectId));
      res.json(overrides.map((o: any) => o.task_visibility_overrides));
    } catch (error) {
      console.error("Error fetching task visibility overrides:", error);
      res.status(500).json({ message: "Failed to fetch task visibility overrides" });
    }
  });

  // Published version routes
  app.get("/api/projects/:projectId/published-versions", isAuthenticated, async (req, res) => {
    try {
      const versions = await storage.getPublishedVersions(req.params.projectId);
      res.json(versions);
    } catch (error) {
      console.error("Error fetching published versions:", error);
      res.status(500).json({ message: "Failed to fetch published versions" });
    }
  });

  app.get("/api/projects/:projectId/published-versions/latest", isAuthenticated, async (req, res) => {
    try {
      const version = await storage.getLatestPublishedVersion(req.params.projectId);
      res.json(version || null);
    } catch (error) {
      console.error("Error fetching latest published version:", error);
      res.status(500).json({ message: "Failed to fetch latest published version" });
    }
  });

  app.get("/api/projects/:projectId/changes-summary", isAuthenticated, async (req, res) => {
    try {
      const projectId = req.params.projectId;
      
      // Get current state
      const currentPhases = await storage.getPhasesByProjectId(projectId);
      const currentIdeas = await storage.getIdeasByProjectId(projectId);
      const currentSettings = await storage.getVisibilitySettings(projectId);
      
      // Get latest published version
      const latestVersion = await storage.getLatestPublishedVersion(projectId);
      
      if (!latestVersion) {
        // First publish - everything is new
        const publicPhases = currentPhases.filter(p => p.isPublic);
        const publicIdeas = currentIdeas.filter(i => i.isPublic);
        
        return res.json({
          isFirstPublish: true,
          changes: [
            ...publicPhases.map(p => ({
              type: 'phase',
              action: 'added',
              id: p.id,
              name: p.name,
              item: p
            })),
            ...publicIdeas.map(i => ({
              type: 'idea',
              action: 'added',
              id: i.id,
              name: i.title,
              item: i
            }))
          ],
          totalChanges: Math.max(1, publicPhases.length + publicIdeas.length),
        });
      }

      const publishedPhases = latestVersion.phases as any[];
      const publishedIdeas = latestVersion.ideas as any[];
      const publishedSettings = latestVersion.visibilitySettings;
      const currentSnapshot = await capturePublicSnapshotSources(projectId);
      const contentChanged = Object.entries({
        projectSnapshot: currentSnapshot.project, phases: currentSnapshot.phases,
        tasks: currentSnapshot.tasks, ideas: currentSnapshot.ideas,
        visibilitySettings: currentSnapshot.settings || {}, costItems: currentSnapshot.costItems,
        taskCosts: currentSnapshot.taskCosts, taskPhotos: currentSnapshot.taskPhotos,
        featuredItems: currentSnapshot.featuredItems, floorplanRooms: currentSnapshot.floorplanRooms,
      }).some(([key, value]) => JSON.stringify(value) !== JSON.stringify((latestVersion as any)[key]));
      
      // Compare phases
      const newPhases = currentPhases.filter(p => 
        p.isPublic && !publishedPhases?.some((pp: any) => pp.id === p.id && pp.isPublic)
      );
      const removedPhases = publishedPhases?.filter((pp: any) => 
        pp.isPublic && !currentPhases.some(p => p.id === pp.id && p.isPublic)
      ) || [];
      
      // Compare ideas
      const newIdeas = currentIdeas.filter(i => 
        i.isPublic && !publishedIdeas?.some((pi: any) => pi.id === i.id && pi.isPublic)
      );
      const removedIdeas = publishedIdeas?.filter((pi: any) => 
        pi.isPublic && !currentIdeas.some(i => i.id === pi.id && i.isPublic)
      ) || [];

      // Build detailed changes array
      const changes = [
        ...newPhases.map(p => ({
          type: 'phase' as const,
          action: 'added' as const,
          id: p.id,
          name: p.name,
          item: p
        })),
        ...removedPhases.map((p: any) => ({
          type: 'phase' as const,
          action: 'removed' as const,
          id: p.id,
          name: p.name,
          item: p
        })),
        ...newIdeas.map(i => ({
          type: 'idea' as const,
          action: 'added' as const,
          id: i.id,
          name: i.title,
          item: i
        })),
        ...removedIdeas.map((i: any) => ({
          type: 'idea' as const,
          action: 'removed' as const,
          id: i.id,
          name: i.title,
          item: i
        }))
      ];

      res.json({
        isFirstPublish: false,
        changes,
        newPhases,
        removedPhases,
        newIdeas,
        removedIdeas,
        settingsChanged: JSON.stringify(currentSettings) !== JSON.stringify(publishedSettings),
        totalChanges: newPhases.length + removedPhases.length + newIdeas.length + removedIdeas.length + (contentChanged ? 1 : 0),
      });
    } catch (error) {
      console.error("Error getting changes summary:", error);
      res.status(500).json({ message: "Failed to get changes summary" });
    }
  });

  const capturePublicSnapshotSources = async (projectId: string) => {
    const project = await storage.getProject(projectId);
    if (!project) throw new Error("Project not found");
    const [phases, tasks, ideas, settings] = await Promise.all([
      storage.getPhasesByProjectId(projectId),
      storage.getTasksByProjectId(projectId),
      storage.getIdeasByProjectId(projectId),
      storage.getVisibilitySettings(projectId),
    ]);
    const [costItems, taskCosts, featuredItems, taskPhotoGroups, addressRooms, projectRooms] = await Promise.all([
      Promise.all(phases.map(phase => storage.getCostItemsByPhaseId(phase.id))).then(groups => groups.flat()),
      Promise.all(tasks.map(task => storage.getTaskCosts(task.id))).then(groups => groups.flat()),
      storage.getFeaturedItemsByProjectId(projectId),
      Promise.all(tasks.map(task => storage.getTaskPhotos(task.id))),
      storage.getAddressFloorplanRooms(project.addressId),
      storage.getFloorplanRoomsByProjectId(project.id),
    ]);
    const floorplanRooms = project.useAddressFloorplan || (projectRooms.length === 0 && addressRooms.length > 0) ? addressRooms : projectRooms;
    return { project, phases, tasks, ideas, settings, costItems, taskCosts, featuredItems, taskPhotos: taskPhotoGroups.flat(), floorplanRooms };
  };

  app.post("/api/projects/:projectId/publish", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const projectId = req.params.projectId;
      const { description } = req.body;
      
      // Get current state
      const snapshotSources = await capturePublicSnapshotSources(projectId);
      const { phases: currentPhases, tasks: currentTasks, ideas: currentIdeas, settings } = snapshotSources;
      const phaseOverrides = await (db as any).select().from(phaseVisibilityOverrides)
        .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
        .where(eq(phases.projectId, projectId));
      const taskOverrides = await (db as any).select().from(taskVisibilityOverrides)
        .innerJoin(tasks, eq(taskVisibilityOverrides.taskId, tasks.id))
        .where(eq(tasks.projectId, projectId));
      const ideaOverrides = await (db as any).select().from(ideaVisibilityOverrides)
        .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
        .where(eq(ideas.projectId, projectId));

      // Get next version number
      const latestVersion = await storage.getLatestPublishedVersion(projectId);
      const versionNumber = (latestVersion?.versionNumber || 0) + 1;

      // Mark all other versions as not latest
      await (db as any).update(publishedVersions)
        .set({ isLatestPublished: false })
        .where(eq(publishedVersions.projectId, projectId));

      // Save published version (capture ALL content, not just public)
      const version = await storage.createPublishedVersion({
        projectId,
        versionNumber,
        description,
        publishedBy: (req.user as any).claims.sub,
        isSnapshot: true,
        isLatestPublished: true,
        label: description || `Version ${versionNumber}`,
        phases: currentPhases,
        tasks: currentTasks,
        ideas: currentIdeas,
        visibilitySettings: settings || {},
        phaseOverrides: phaseOverrides.map((o: any) => o.phase_visibility_overrides),
        taskOverrides: taskOverrides.map((o: any) => o.task_visibility_overrides),
        ideaOverrides: ideaOverrides.map((o: any) => o.idea_visibility_overrides),
        projectSnapshot: snapshotSources.project,
        costItems: snapshotSources.costItems,
        taskCosts: snapshotSources.taskCosts,
        featuredItems: snapshotSources.featuredItems,
        taskPhotos: snapshotSources.taskPhotos,
        floorplanRooms: snapshotSources.floorplanRooms,
      });

      res.json(version);
    } catch (error) {
      console.error("Error publishing version:", error);
      res.status(500).json({ message: "Failed to publish version" });
    }
  });

  app.post("/api/projects/:projectId/snapshot", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const projectId = req.params.projectId;
      const { description } = req.body;
      
      // Get current state
      const snapshotSources = await capturePublicSnapshotSources(projectId);
      const { phases: currentPhases, tasks: currentTasks, ideas: currentIdeas, settings } = snapshotSources;
      const phaseOverrides = await (db as any).select().from(phaseVisibilityOverrides)
        .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
        .where(eq(phases.projectId, projectId));
      const taskOverrides = await (db as any).select().from(taskVisibilityOverrides)
        .innerJoin(tasks, eq(taskVisibilityOverrides.taskId, tasks.id))
        .where(eq(tasks.projectId, projectId));
      const ideaOverrides = await (db as any).select().from(ideaVisibilityOverrides)
        .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
        .where(eq(ideas.projectId, projectId));

      // Get next version number
      const latestVersion = await storage.getLatestPublishedVersion(projectId);
      const versionNumber = (latestVersion?.versionNumber || 0) + 1;

      // Save snapshot (NOT published, capture ALL content)
      const version = await storage.createPublishedVersion({
        projectId,
        versionNumber,
        description,
        publishedBy: (req.user as any).claims.sub,
        isSnapshot: true,
        isLatestPublished: false,
        label: description || `Snapshot ${versionNumber}`,
        phases: currentPhases,
        tasks: currentTasks,
        ideas: currentIdeas,
        visibilitySettings: settings || {},
        phaseOverrides: phaseOverrides.map((o: any) => o.phase_visibility_overrides),
        taskOverrides: taskOverrides.map((o: any) => o.task_visibility_overrides),
        ideaOverrides: ideaOverrides.map((o: any) => o.idea_visibility_overrides),
        projectSnapshot: snapshotSources.project,
        costItems: snapshotSources.costItems,
        taskCosts: snapshotSources.taskCosts,
        featuredItems: snapshotSources.featuredItems,
        taskPhotos: snapshotSources.taskPhotos,
        floorplanRooms: snapshotSources.floorplanRooms,
      });

      res.json(version);
    } catch (error) {
      console.error("Error creating snapshot:", error);
      res.status(500).json({ message: "Failed to create snapshot" });
    }
  });

  app.post("/api/projects/:projectId/rollback/:versionId", isAuthenticated, async (req, res) => {
    try {
      const { projectId, versionId } = req.params;
      
      // Get the version to rollback to
      const versions = await storage.getPublishedVersions(projectId);
      const targetVersion = versions.find(v => v.id === versionId);
      
      if (!targetVersion) {
        return res.status(404).json({ message: "Version not found" });
      }

      const snapshotPhases = targetVersion.phases as any[];
      const snapshotIdeas = targetVersion.ideas as any[];
      const snapshotSettings = targetVersion.visibilitySettings as any;

      // Rollback phases
      const currentPhases = await storage.getPhasesByProjectId(projectId);
      for (const phase of currentPhases) {
        const versionPhase = snapshotPhases.find((p: any) => p.id === phase.id);
        await storage.updatePhase(phase.id, {
          isPublic: versionPhase?.isPublic || false,
        });
      }

      // Rollback ideas
      const currentIdeas = await storage.getIdeasByProjectId(projectId);
      for (const idea of currentIdeas) {
        const versionIdea = snapshotIdeas.find((i: any) => i.id === idea.id);
        await storage.updateIdea(idea.id, {
          isPublic: versionIdea?.isPublic || false,
        });
      }

      // Rollback settings
      if (snapshotSettings) {
        const { createdAt, updatedAt, id, ...settingsToRestore } = snapshotSettings;
        await storage.upsertVisibilitySettings({
          ...settingsToRestore,
          projectId,
        });
      }

      // Mark all versions as not latest, then mark target as latest
      await (db as any).update(publishedVersions)
        .set({ isLatestPublished: false })
        .where(eq(publishedVersions.projectId, projectId));
      
      await (db as any).update(publishedVersions)
        .set({ isLatestPublished: true })
        .where(eq(publishedVersions.id, versionId));

      res.json({ success: true, version: targetVersion });
    } catch (error) {
      console.error("Error rolling back version:", error);
      res.status(500).json({ message: "Failed to rollback version" });
    }
  });

  // Draft snapshot routes
  app.get("/api/projects/:projectId/draft-snapshots", isAuthenticated, async (req, res) => {
    try {
      const snapshots = await storage.getDraftSnapshots(req.params.projectId);
      res.json(snapshots);
    } catch (error) {
      console.error("Error fetching draft snapshots:", error);
      res.status(500).json({ message: "Failed to fetch draft snapshots" });
    }
  });

  app.post("/api/projects/:projectId/draft-snapshots", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const projectId = req.params.projectId;
      const { name, description } = req.body;
      
      // Get current state
      const currentPhases = await storage.getPhasesByProjectId(projectId);
      const currentIdeas = await storage.getIdeasByProjectId(projectId);
      const settings = await storage.getVisibilitySettings(projectId);
      const phaseOverrides = await (db as any).select().from(phaseVisibilityOverrides)
        .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
        .where(eq(phases.projectId, projectId));
      const ideaOverrides = await (db as any).select().from(ideaVisibilityOverrides)
        .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
        .where(eq(ideas.projectId, projectId));

      // Create snapshot
      const snapshot = {
        phases: currentPhases.filter(p => p.isPublic),
        ideas: currentIdeas.filter(i => i.isPublic),
        settings,
        phaseOverrides: phaseOverrides.map((o: any) => o.phase_visibility_overrides),
        ideaOverrides: ideaOverrides.map((o: any) => o.idea_visibility_overrides),
      };

      // Save draft snapshot
      const draft = await storage.createDraftSnapshot({
        projectId,
        name,
        description,
        savedBy: (req.user as any).claims.sub,
        snapshot,
      });

      res.json(draft);
    } catch (error) {
      console.error("Error creating draft snapshot:", error);
      res.status(500).json({ message: "Failed to create draft snapshot" });
    }
  });

  app.delete("/api/projects/:projectId/draft-snapshots/:snapshotId", isAuthenticated, async (req, res) => {
    try {
      await storage.deleteDraftSnapshot(req.params.snapshotId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting draft snapshot:", error);
      res.status(500).json({ message: "Failed to delete draft snapshot" });
    }
  });


  app.get("/api/public/branding", async (_req, res) => {
    res.json({ renovoteBranding: getEntitlements().renovoteBranding });
  });

  app.get("/api/public-addresses", async (_req, res) => {
    try {
      res.set("Cache-Control", "no-store");
      res.json(await storage.getPublicAddresses());
    } catch (error) {
      console.error("Error fetching public addresses:", error);
      res.status(500).json({ message: "Failed to fetch public addresses" });
    }
  });

  app.get("/api/public-projects", async (req, res) => {
    try {
      // Prevent caching to ensure latest published content is always shown
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      
      // Get all projects that have published versions and are marked as public
      const publishedProjects = await (db as any)
        .select({
          project: publishedVersions.projectSnapshot,
          fallbackProject: projects,
          publishedAt: publishedVersions.createdAt,
        })
        .from(publishedVersions)
        .innerJoin(projects, eq(publishedVersions.projectId, projects.id))
        .where(and(
          eq(publishedVersions.isLatestPublished, true),
          eq(projects.isPublic, true)
        ));
      
      res.json(publishedProjects.flatMap((row: any) => {
        const project = projectPublicProject(row.project) ?? projectPublicProject(row.fallbackProject);
        return project ? [{ ...project, publishedAt: row.publishedAt }] : [];
      }));
    } catch (error) {
      console.error("Error fetching public projects:", error);
      res.status(500).json({ message: "Failed to fetch public projects" });
    }
  });

  // Public showcase metadata is read from the current project, but only when
  // the project has an explicitly published public version.
  app.get("/api/showcase/:projectId", async (req, res) => {
    try {
      const [project] = await (db as any)
        .select({ project: projects, projectSnapshot: publishedVersions.projectSnapshot, settings: publishedVersions.visibilitySettings })
        .from(projects)
        .innerJoin(publishedVersions, and(
          eq(publishedVersions.projectId, projects.id),
          eq(publishedVersions.isLatestPublished, true),
        ))
        .where(and(eq(projects.id, req.params.projectId), eq(projects.isPublic, true)))
        .limit(1);
      if (!project) return res.status(404).json({ message: "Public project not found" });
      res.set("Cache-Control", "no-cache, no-store, must-revalidate");
      const projected = projectPublicProject(project.projectSnapshot, project.settings) ?? projectPublicProject(project.project, project.settings);
      if (!projected) return res.status(404).json({ message: "Public project not found" });
      res.json(projected);
    } catch (error) {
      console.error("Error fetching showcase project:", error);
      res.status(500).json({ message: "Failed to fetch project" });
    }
  });

  app.get("/api/showcase/:projectId/phases", async (req, res) => {
    try {
      // Prevent caching to ensure latest published content is always shown
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      
      const { projectId } = req.params;
      
      // Find the published version for this project
      const [latestPublished] = await (db as any)
        .select({
          phases: publishedVersions.phases,
          visibilitySettings: publishedVersions.visibilitySettings,
          phaseOverrides: publishedVersions.phaseOverrides,
        })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(
          eq(publishedVersions.projectId, projectId),
          eq(publishedVersions.isLatestPublished, true),
          eq(projects.isPublic, true)
        ))
        .limit(1);
      
      if (!latestPublished) {
        return res.json([]);
      }
      
      res.json(projectPublicItems("phase", latestPublished.phases, latestPublished.visibilitySettings, latestPublished.phaseOverrides));
    } catch (error) {
      console.error("Error fetching showcase phases:", error);
      res.status(500).json({ message: "Failed to fetch phases" });
    }
  });

  app.get("/api/showcase/:projectId/ideas", async (req, res) => {
    try {
      // Prevent caching to ensure latest published content is always shown
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      
      const { projectId } = req.params;
      
      // Find the published version for this project
      const [latestPublished] = await (db as any)
        .select({
          ideas: publishedVersions.ideas,
          visibilitySettings: publishedVersions.visibilitySettings,
          ideaOverrides: publishedVersions.ideaOverrides,
        })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(
          eq(publishedVersions.projectId, projectId),
          eq(publishedVersions.isLatestPublished, true),
          eq(projects.isPublic, true)
        ))
        .limit(1);
      
      if (!latestPublished) {
        return res.json([]);
      }
      
      const publicIdeas = projectPublicItems("idea", latestPublished.ideas, latestPublished.visibilitySettings, latestPublished.ideaOverrides);
      const ideasWithVotes = await Promise.all(
        publicIdeas.map(async (idea: any) => {
          const votes = await storage.getVotesByIdeaId(idea.id);
          const totalVotes = votes.reduce((sum, vote) => sum + vote.value, 0);
          return { ...idea, votes: totalVotes };
        })
      );
      res.json(ideasWithVotes);
    } catch (error) {
      console.error("Error fetching showcase ideas:", error);
      res.status(500).json({ message: "Failed to fetch ideas" });
    }
  });

  app.get("/api/showcase/:projectId/floorplan-rooms", async (req, res) => {
    try {
      // Prevent caching to ensure latest published content is always shown
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      
      const [published] = await (db as any).select({
        rooms: publishedVersions.floorplanRooms,
        phases: publishedVersions.phases,
        settings: publishedVersions.visibilitySettings,
        overrides: publishedVersions.phaseOverrides,
      }).from(publishedVersions).innerJoin(projects, eq(projects.id, publishedVersions.projectId)).innerJoin(addresses, eq(addresses.id, projects.addressId)).where(and(
        eq(publishedVersions.projectId, req.params.projectId),
        eq(publishedVersions.isLatestPublished, true),
        eq(projects.isPublic, true),
        eq(addresses.isPublic, true),
      )).limit(1);
      if (!published) return res.json([]);
      const publicPhaseIds = new Set(projectPublicItems("phase", published.phases, published.settings, published.overrides).map(phase => phase.id));
      res.json(projectPublicFloorplanRooms(published.rooms, published.settings, publicPhaseIds));
    } catch (error) {
      console.error("Error fetching showcase floorplan rooms:", error);
      res.status(500).json({ message: "Failed to fetch floorplan rooms" });
    }
  });

  app.get("/api/projects/:projectId/floorplan-background", isAuthenticated, async (req, res) => {
    const project = await storage.getProject(req.params.projectId);
    const address = project ? await storage.getAddress(project.addressId) : undefined;
    res.json({ effectiveFloorplanUrl: project?.useAddressFloorplan ? (address?.floorplanUrl ?? project.floorplanUrl ?? null) : (project?.floorplanUrl ?? null) });
  });

  app.get("/api/showcase/:projectId/floorplan-background", async (req, res) => {
    const [row] = await (db as any).select({ projectFloorplanUrl: projects.floorplanUrl, useAddressFloorplan: projects.useAddressFloorplan, addressFloorplanUrl: addresses.floorplanUrl })
      .from(projects).innerJoin(addresses, eq(addresses.id, projects.addressId))
      .where(and(eq(projects.id, req.params.projectId), eq(projects.isPublic, true), eq(addresses.isPublic, true))).limit(1);
    if (!row) return res.json({ effectiveFloorplanUrl: null });
    res.json({ effectiveFloorplanUrl: row.useAddressFloorplan ? (row.addressFloorplanUrl ?? row.projectFloorplanUrl ?? null) : (row.projectFloorplanUrl ?? null) });
  });

  app.get("/api/showcase/:projectId/tasks", async (req, res) => {
    try {
      const [published] = await (db as any)
        .select({ tasks: publishedVersions.tasks, overrides: publishedVersions.taskOverrides, settings: publishedVersions.visibilitySettings })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(
          eq(publishedVersions.projectId, req.params.projectId),
          eq(publishedVersions.isLatestPublished, true),
          eq(projects.isPublic, true),
        ))
        .limit(1);
      if (!published) return res.json([]);
      res.json(projectPublicItems("task", published.tasks, published.settings, published.overrides));
    } catch (error) {
      console.error("Error fetching showcase tasks:", error);
      res.status(500).json({ message: "Failed to fetch tasks" });
    }
  });

  const getProjectCostItems = async (projectId: string) => {
    const projectPhases = await storage.getPhasesByProjectId(projectId);
    return (await Promise.all(projectPhases.map((phase) => storage.getCostItemsByPhaseId(phase.id)))).flat();
  };

  app.get("/api/projects/:projectId/cost-items", isAuthenticated, async (req, res) => {
    try {
      res.json(await getProjectCostItems(req.params.projectId));
    } catch (error) {
      console.error("Error fetching project cost items:", error);
      res.status(500).json({ message: "Failed to fetch cost items" });
    }
  });

  app.get("/api/showcase/:projectId/cost-items", async (req, res) => {
    try {
      const [published] = await (db as any)
        .select({ phases: publishedVersions.phases, costs: publishedVersions.costItems, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.phaseOverrides })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(
          eq(publishedVersions.projectId, req.params.projectId),
          eq(publishedVersions.isLatestPublished, true),
          eq(projects.isPublic, true),
        ))
        .limit(1);
      if (!published) return res.json([]);
      res.json(projectPublicCosts("phase", published.phases, published.costs, published.settings, published.overrides));
    } catch (error) {
      console.error("Error fetching showcase cost items:", error);
      res.status(500).json({ message: "Failed to fetch cost items" });
    }
  });

  app.get("/api/showcase/:projectId/task-costs", async (req, res) => {
    try {
      const [published] = await (db as any)
        .select({ tasks: publishedVersions.tasks, costs: publishedVersions.taskCosts, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.taskOverrides })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(eq(publishedVersions.projectId, req.params.projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
        .limit(1);
      if (!published) return res.json([]);
      const costs = projectPublicCosts("task", published.tasks, published.costs, published.settings, published.overrides);
      const vendors = await storage.getVendorsByProjectId(req.params.projectId);
      const vendorsById = new Map(vendors.map((vendor) => [vendor.id, vendor]));
      res.json(costs.map(({ vendorId, ...cost }) => {
        const vendor = vendorId ? vendorsById.get(vendorId as string) : undefined;
        if (vendor?.showPricePublic) {
          return { ...cost, vendorId: vendor.id, vendorName: vendor.businessName ?? vendor.contactName ?? "Vendor" };
        }
        // Hide vendor identity but keep the amount so public totals still add up.
        return { ...cost, vendorId: null, vendorName: vendorId ? "Vendor" : null };
      }));
    } catch (error) {
      console.error("Error fetching showcase task costs:", error);
      res.status(500).json({ message: "Failed to fetch task costs" });
    }
  });

  app.get("/api/showcase/:projectId/featured-items", async (req, res) => {
    try {
      const [published] = await (db as any)
        .select({ ideas: publishedVersions.ideas, items: publishedVersions.featuredItems, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.ideaOverrides })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(eq(publishedVersions.projectId, req.params.projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
        .limit(1);
      if (!published) return res.json([]);
      const publicIdeaIds = new Set(projectPublicItems("idea", published.ideas, published.settings, []).map((idea) => idea.id));
      const settings = snapshotRecord(published.settings);
      const overrides = snapshotArray(published.overrides);
      const items = snapshotArray(published.items)
        .filter((item) => publicIdeaIds.has(item.ideaId) && publicBoolean(item.isPublic))
        .map(({ id, ideaId, taskId, sourceUrl, name, description, imageUrl, retailerName, observedPrice, purchasedPrice, currency, scrapedAt, renovoteAffiliate }) => {
          const result: Record<string, unknown> = { id, ideaId, taskId, sourceUrl, name, description, imageUrl, retailerName, currency, scrapedAt, renovoteAffiliate: publicBoolean(renovoteAffiliate) };
          const override = overrides.find((candidate) => candidate.ideaId === ideaId);
          if (fieldIsPublic("price", settings, override)) {
            result.observedPrice = observedPrice;
            result.purchasedPrice = purchasedPrice;
          }
          return result;
        });
      res.json(items);
    } catch (error) {
      console.error("Error fetching showcase featured items:", error);
      res.status(500).json({ message: "Failed to fetch featured items" });
    }
  });

  app.get("/api/showcase/:projectId/task-photos", async (req, res) => {
    try {
      const [published] = await (db as any)
        .select({ tasks: publishedVersions.tasks, photos: publishedVersions.taskPhotos, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.taskOverrides })
        .from(publishedVersions)
        .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
        .where(and(eq(publishedVersions.projectId, req.params.projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
        .limit(1);
      if (!published) return res.json([]);
      const publicTaskIds = new Set(projectPublicItems("task", published.tasks, published.settings, published.overrides).map((task) => task.id));
      res.json(snapshotArray(published.photos)
        .filter((photo) => publicTaskIds.has(photo.taskId))
        .map(({ id, taskId, photoUrl, caption, photoType, order }) => ({ id, taskId, photoUrl, caption, photoType, order })));
    } catch (error) {
      console.error("Error fetching public task photos:", error);
      res.status(500).json({ message: "Failed to fetch task photos" });
    }
  });

  app.get("/api/projects/:projectId/task-photos", isAuthenticated, async (req, res) => {
    const tasks = await storage.getTasksByProjectId(req.params.projectId);
    const photos = await Promise.all(tasks.map((task) => storage.getTaskPhotos(task.id)));
    res.json(photos.flat());
  });

  app.get("/api/projects/:projectId/featured-items", isAuthenticated, async (req, res) => {
    res.json(await storage.getFeaturedItemsByProjectId(req.params.projectId));
  });

  app.post("/api/ideas/:ideaId/featured-items", isAuthenticated, async (req, res) => {
    try {
      const idea = await storage.getIdea(req.params.ideaId);
      if (!idea) return res.status(404).json({ message: "Idea not found" });
      if (!await canAccessProject(idea.projectId, (req as AuthRequest).user!.claims.sub, true)) return res.status(403).json({ message: "Item access denied" });
      const existingItems = await storage.getFeaturedItemsByProjectId(idea.projectId);
      const itemLimit = await checkItemsPerProjectLimit(existingItems.length);
      if (!itemLimit.allowed) {
        return res.status(403).json({ message: entitlementMessages.maxItemsPerProject(itemLimit.limit) });
      }
      const parsed = insertFeaturedItemSchema.parse({ ...req.body, ideaId: idea.id });
      for (const value of [parsed.observedPrice, parsed.purchasedPrice]) {
        if (value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)) return res.status(400).json({ message: "Invalid price" });
      }
      parsed.taskId = idea.taskId;
      res.status(201).json(await storage.createFeaturedItem(parsed));
    } catch (error) {
      res.status(400).json({ message: "Failed to create featured item" });
    }
  });

  app.patch("/api/featured-items/:id", isAuthenticated, async (req, res) => {
    try {
      const item = await storage.getFeaturedItem(req.params.id);
      const idea = item ? await storage.getIdea(item.ideaId) : undefined;
      if (!idea || !await canAccessProject(idea.projectId, (req as AuthRequest).user!.claims.sub, true)) return res.status(403).json({ message: "Item access denied" });
      const parsed = insertFeaturedItemSchema.partial().omit({ ideaId: true, taskId: true }).parse(req.body);
      for (const value of [parsed.observedPrice, parsed.purchasedPrice]) {
        if (value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)) return res.status(400).json({ message: "Invalid price" });
      }
      res.json(await storage.updateFeaturedItem(req.params.id, parsed));
    } catch (error) {
      res.status(400).json({ message: "Failed to update featured item" });
    }
  });

  app.delete("/api/featured-items/:id", isAuthenticated, async (req, res) => {
    const item = await storage.getFeaturedItem(req.params.id);
    const idea = item ? await storage.getIdea(item.ideaId) : undefined;
    if (!idea || !await canAccessProject(idea.projectId, (req as AuthRequest).user!.claims.sub, true)) return res.status(403).json({ message: "Item access denied" });
    await storage.deleteFeaturedItem(req.params.id);
    res.json({ success: true });
  });

  // Phase routes
  app.get("/api/projects/:projectId/phases", isAuthenticated, async (req, res) => {
    try {
      const phases = await storage.getPhasesByProjectId(req.params.projectId);
      res.json(phases);
    } catch (error) {
      console.error("Error fetching phases:", error);
      res.status(500).json({ message: "Failed to fetch phases" });
    }
  });

  app.get("/api/projects/:projectId/budget-summary", isAuthenticated, async (req, res) => {
    try {
      const projectId = req.params.projectId;
      const [phases, tasks, vendors] = await Promise.all([
        storage.getPhasesByProjectId(projectId),
        storage.getTasksByProjectId(projectId),
        storage.getVendorsByProjectId(projectId),
      ]);

      const [costItemsByPhaseEntries, taskCostsByTaskEntries] = await Promise.all([
        Promise.all(
          phases.map(async (phase) => ({
            phaseId: phase.id,
            items: await storage.getCostItemsByPhaseId(phase.id),
          })),
        ),
        Promise.all(
          tasks.map(async (task) => ({
            taskId: task.id,
            costs: await storage.getTaskCosts(task.id),
          })),
        ),
      ]);

      const costItemsByPhase = new Map<string, typeof costItemsByPhaseEntries[number]["items"]>();
      for (const entry of costItemsByPhaseEntries) {
        costItemsByPhase.set(entry.phaseId, entry.items);
      }

      const taskCostsByTaskId = new Map<string, typeof taskCostsByTaskEntries[number]["costs"]>();
      for (const entry of taskCostsByTaskEntries) {
        taskCostsByTaskId.set(entry.taskId, entry.costs);
      }

      const tasksById = new Map(tasks.map((task) => [task.id, task] as const));
      const vendorsById = new Map(vendors.map((vendor) => [vendor.id, vendor] as const));
      const allCategories = new Set<string>();

      const toAmount = (value: unknown): number => {
        if (value == null) return 0;
        if (typeof value === "number") {
          return Number.isFinite(value) ? value : 0;
        }
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
      };

      const toIsoString = (value: unknown): string | null => {
        if (!value) return null;
        if (value instanceof Date) {
          return Number.isNaN(value.getTime()) ? null : value.toISOString();
        }
        const parsed = new Date(value as string);
        return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
      };

      const buildSparkline = (entries: Array<{ amount: number; occurredOn: string | null }>) => {
        const sorted = [...entries].sort((a, b) => {
          const left = a.occurredOn ?? "";
          const right = b.occurredOn ?? "";
          if (left === right) return 0;
          return left < right ? -1 : 1;
        });
        let running = 0;
        return sorted.map((entry) => {
          running += entry.amount;
          return { date: entry.occurredOn, total: running };
        });
      };

      const phaseSummaries = phases.map((phase) => {
        const phaseCostItems = costItemsByPhase.get(phase.id) ?? [];
        const phaseTasks = tasks.filter((task) => task.phaseId === phase.id);
        const phaseTaskCosts = phaseTasks.flatMap((task) => taskCostsByTaskId.get(task.id) ?? []);

        const ledger = [] as Array<{
          id: string;
          type: "costItem" | "taskCost";
          label: string;
          category: string;
          description: string | null;
          amount: number;
          estimated: number | null;
          occurredOn: string | null;
          taskId?: string | null;
          taskName?: string | null;
          vendorId?: string | null;
          vendorName?: string | null;
        }>;

        let costItemEstimatedTotal = 0;
        let costItemActualTotal = 0;

        for (const item of phaseCostItems) {
          const estimated = toAmount(item.estimatedCost);
          const actual = toAmount(item.actualCost);
          costItemEstimatedTotal += estimated;
          costItemActualTotal += actual;
          allCategories.add(item.category);
          ledger.push({
            id: item.id,
            type: "costItem",
            label: item.category,
            category: item.category,
            description: item.description ?? null,
            amount: actual,
            estimated,
            occurredOn: toIsoString(item.updatedAt ?? item.createdAt ?? null),
          });
        }

        let taskActualTotal = 0;

        for (const cost of phaseTaskCosts) {
          const amount = toAmount(cost.amount);
          taskActualTotal += amount;
          const task = tasksById.get(cost.taskId);
          const vendor = cost.vendorId ? vendorsById.get(cost.vendorId) : undefined;
          ledger.push({
            id: cost.id,
            type: "taskCost",
            label: task?.name ?? "Task Cost",
            category: task?.name ?? "Task Cost",
            description: cost.description ?? null,
            amount,
            estimated: null,
            occurredOn: toIsoString(cost.paidDate ?? cost.createdAt ?? null),
            taskId: cost.taskId,
            taskName: task?.name ?? null,
            vendorId: cost.vendorId ?? null,
            vendorName: vendor?.businessName ?? vendor?.contactName ?? null,
          });
        }

        const phaseEstimate = toAmount((phase as any)?.estimatedCost ?? 0);
        const estimatedTotal = phaseEstimate + costItemEstimatedTotal;
        const actualTotal = costItemActualTotal + taskActualTotal;
        const variance = actualTotal - estimatedTotal;

        const sparkline = buildSparkline(
          ledger.map((entry) => ({ amount: entry.amount, occurredOn: entry.occurredOn })),
        );

        // Mirrors the client's derived phase status (PhaseCard computes it from tasks
        // rather than the phase's own, no-longer-written `status` column).
        const isCompleted = phaseTasks.length > 0 && phaseTasks.every((task) => task.status === "completed");

        return {
          id: phase.id,
          name: phase.name ?? "Phase",
          progress: typeof (phase as any)?.progress === "number" ? (phase as any)?.progress : null,
          order: typeof (phase as any)?.order === "number" ? (phase as any)?.order : null,
          isCompleted,
          totals: {
            actual: actualTotal,
            estimated: estimatedTotal,
            variance,
            costItemActual: costItemActualTotal,
            taskActual: taskActualTotal,
            phaseEstimate,
          },
          categories: Array.from(new Set(phaseCostItems.map((item) => item.category))),
          ledger,
          sparkline,
        };
      });

      phaseSummaries.sort((a, b) => {
        const left = a.order ?? 0;
        const right = b.order ?? 0;
        if (left === right) return a.name.localeCompare(b.name);
        return left - right;
      });

      res.json({
        projectId,
        generatedAt: new Date().toISOString(),
        vendors: vendors.map((vendor) => ({
          id: vendor.id,
          name: vendor.businessName ?? vendor.contactName ?? vendor.email ?? "Vendor",
        })),
        categories: Array.from(allCategories),
        phases: phaseSummaries,
      });
    } catch (error) {
      console.error("Error building budget summary:", error);
      res.status(500).json({ message: "Failed to build budget summary" });
    }
  });

  app.post("/api/phases", isAuthenticated, async (req, res) => {
    try {
      const data = insertPhaseSchema.parse(req.body);

      if (data.isPublic === undefined && data.projectId) {
        const visibilitySettings = await storage.getVisibilitySettings(data.projectId);
        if (visibilitySettings) {
          data.isPublic = visibilitySettings.defaultNewItemsPublic;
        }
      }
      
      const phase = await storage.createPhase(data);
      res.json(phase);
    } catch (error) {
      console.error("Error creating phase:", error);
      res.status(400).json({ message: "Failed to create phase" });
    }
  });

  app.patch("/api/phases/:id", isAuthenticated, async (req, res) => {
    try {
      const updateData: any = { ...req.body };
      
      // Convert date strings to Date objects
      if (updateData.startDate && typeof updateData.startDate === 'string') {
        updateData.startDate = updateData.startDate ? new Date(updateData.startDate) : null;
      }
      if (updateData.endDate && typeof updateData.endDate === 'string') {
        updateData.endDate = updateData.endDate ? new Date(updateData.endDate) : null;
      }
      
      const data = insertPhaseSchema.partial().parse(updateData);
      const phase = await storage.updatePhase(req.params.id, data);
      res.json(phase);
    } catch (error) {
      console.error("Error updating phase:", error);
      res.status(400).json({ message: "Failed to update phase" });
    }
  });

  app.delete("/api/phases/:id", isAuthenticated, async (req, res) => {
    try {
      await storage.deletePhase(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting phase:", error);
      res.status(400).json({ message: "Failed to delete phase" });
    }
  });

  app.patch("/api/phases/:id/visibility", isAuthenticated, async (req, res) => {
    try {
      const { isPublic } = req.body;
      const phase = await storage.updatePhase(req.params.id, { isPublic });
      res.json(phase);
    } catch (error) {
      console.error("Error updating phase visibility:", error);
      res.status(400).json({ message: "Failed to update phase visibility" });
    }
  });

  // Task routes
  app.get("/api/projects/:projectId/tasks", isAuthenticated, async (req, res) => {
    try {
      const tasks = await storage.getTasksByProjectId(req.params.projectId);
      res.json(tasks);
    } catch (error) {
      console.error("Error fetching tasks:", error);
      res.status(500).json({ message: "Failed to fetch tasks" });
    }
  });

  app.get("/api/phases/:phaseId/tasks", isAuthenticated, async (req, res) => {
    try {
      const tasks = await storage.getTasksByPhaseId(req.params.phaseId);
      res.json(tasks);
    } catch (error) {
      console.error("Error fetching tasks:", error);
      res.status(500).json({ message: "Failed to fetch tasks" });
    }
  });

  app.get("/api/tasks/:id", isAuthenticated, async (req, res) => {
    try {
      const task = await storage.getTask(req.params.id);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      res.json(task);
    } catch (error) {
      console.error("Error fetching task:", error);
      res.status(500).json({ message: "Failed to fetch task" });
    }
  });

  app.post("/api/tasks", isAuthenticated, async (req, res) => {
    try {
      const data = insertTaskSchema.parse(req.body);
      const task = await storage.createTask(data);
      res.json(task);
    } catch (error) {
      console.error("Error creating task:", error);
      res.status(400).json({ message: "Failed to create task" });
    }
  });

  app.patch("/api/tasks/:id", isAuthenticated, async (req, res) => {
    try {
      const data = insertTaskSchema.partial().parse(req.body);
      const task = await storage.updateTask(req.params.id, data);
      res.json(task);
    } catch (error) {
      console.error("Error updating task:", error);
      res.status(400).json({ message: "Failed to update task" });
    }
  });

  app.delete("/api/tasks/:id", isAuthenticated, async (req, res) => {
    try {
      const task = await storage.getTask(req.params.id);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      const [photos, ideas] = await Promise.all([
        storage.getTaskPhotos(task.id),
        storage.getIdeasByTaskId(task.id),
      ]);
      const rollbackAssets = await removeManagedAssets([
        task.featuredPhotoUrl,
        ...photos.map((photo) => photo.photoUrl),
        ...ideas.flatMap((idea) => idea.imageUrls ?? []),
      ]);
      try {
        await storage.deleteTask(task.id);
      } catch (error) {
        await rollbackAssets();
        throw error;
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting task:", error);
      res.status(400).json({ message: "Failed to delete task" });
    }
  });

  app.patch("/api/tasks/:id/visibility", isAuthenticated, async (req, res) => {
    try {
      const { isPublic } = req.body;
      const task = await storage.updateTask(req.params.id, { isPublic });
      res.json(task);
    } catch (error) {
      console.error("Error updating task visibility:", error);
      res.status(400).json({ message: "Failed to update task visibility" });
    }
  });

  // Task room routes
  app.get("/api/tasks/:taskId/rooms", isAuthenticated, async (req, res) => {
    try {
      const taskRooms = await storage.getTaskRooms(req.params.taskId);
      res.json(taskRooms);
    } catch (error) {
      console.error("Error fetching task rooms:", error);
      res.status(500).json({ message: "Failed to fetch task rooms" });
    }
  });

  app.post("/api/tasks/:taskId/rooms", isAuthenticated, async (req, res) => {
    try {
      const data = insertTaskRoomSchema.parse({
        taskId: req.params.taskId,
        roomId: req.body.roomId,
      });
      const taskRoom = await storage.createTaskRoom(data);
      res.json(taskRoom);
    } catch (error) {
      console.error("Error adding task room:", error);
      res.status(400).json({ message: "Failed to add task room" });
    }
  });

  app.delete("/api/task-rooms/:id", isAuthenticated, async (req, res) => {
    try {
      await storage.deleteTaskRoom(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting task room:", error);
      res.status(400).json({ message: "Failed to delete task room" });
    }
  });

  // Task photo routes
  app.get("/api/tasks/:taskId/photos", isAuthenticated, async (req, res) => {
    try {
      const photos = await storage.getTaskPhotos(req.params.taskId);
      res.json(photos);
    } catch (error) {
      console.error("Error fetching task photos:", error);
      res.status(500).json({ message: "Failed to fetch task photos" });
    }
  });

  app.post("/api/tasks/:taskId/photos", isAuthenticated, upload.single("photo"), async (req: AuthRequest, res) => {
    try {
      let photoUrl = req.body.photoUrl;
      
      if (req.file) {
        const storageLimit = await checkStorageLimit(req.file.size);
        if (!storageLimit.allowed) {
          return res.status(403).json({ message: entitlementMessages.storageBytes(storageLimit.limit) });
        }
        const task = await storage.getTask(req.params.taskId);
        const { url } = await storeUploadedAsset("tasks/photos", req.file, {
          projectId: task?.projectId,
          uploadedBy: req.user?.claims.sub,
        });
        photoUrl = url;
      }

      const data = insertTaskPhotoSchema.parse({
        taskId: req.params.taskId,
        photoUrl,
        caption: req.body.caption,
        photoType: req.body.photoType || null,
        order: parseInt(req.body.order || '0'),
      });
      const photo = await storage.createTaskPhoto(data);
      res.json(photo);
    } catch (error) {
      console.error("Error adding task photo:", error);
      res.status(400).json({ message: "Failed to add task photo" });
    }
  });

  app.post("/api/tasks/:taskId/featured-photo", isAuthenticated, upload.single("photo"), async (req: AuthRequest, res) => {
    if (!req.file) return res.status(400).json({ message: "Photo is required" });
    const task = await storage.getTask(req.params.taskId);
    if (!task) return res.status(404).json({ message: "Task not found" });
    const storageLimit = await checkStorageLimit(req.file.size);
    if (!storageLimit.allowed) {
      return res.status(403).json({ message: entitlementMessages.storageBytes(storageLimit.limit) });
    }
    const uploaded = await storeUploadedAsset("tasks/featured", req.file, { projectId: task.projectId, uploadedBy: req.user?.claims.sub });
    const restoreOld = await removeManagedAssets([task.featuredPhotoUrl], { replacing: true });
    try {
      res.json(await storage.updateTask(task.id, { featuredPhotoUrl: uploaded.url }));
    } catch (error) {
      await restoreOld();
      await removeManagedAssets([uploaded.url]);
      throw error;
    }
  });

  app.patch("/api/task-photos/:id", isAuthenticated, async (req, res) => {
    try {
      const data = insertTaskPhotoSchema.partial().parse(req.body);
      const photo = await storage.updateTaskPhoto(req.params.id, data);
      res.json(photo);
    } catch (error) {
      console.error("Error updating task photo:", error);
      res.status(400).json({ message: "Failed to update task photo" });
    }
  });

  app.delete("/api/task-photos/:id", isAuthenticated, async (req, res) => {
    try {
      const photo = await storage.getTaskPhoto(req.params.id);
      if (!photo) {
        return res.status(404).json({ message: "Task photo not found" });
      }
      const rollbackAssets = await removeManagedAssets([photo.photoUrl]);
      try {
        await storage.deleteTaskPhoto(photo.id);
      } catch (error) {
        await rollbackAssets();
        throw error;
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting task photo:", error);
      res.status(400).json({ message: "Failed to delete task photo" });
    }
  });

  // Task cost routes
  app.get("/api/tasks/:taskId/costs", isAuthenticated, async (req, res) => {
    try {
      const costs = await storage.getTaskCosts(req.params.taskId);
      res.json(costs);
    } catch (error) {
      console.error("Error fetching task costs:", error);
      res.status(500).json({ message: "Failed to fetch task costs" });
    }
  });

  app.post("/api/tasks/:taskId/costs", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const task = await storage.getTask(req.params.taskId);
      if (!task || !await canAccessProject(task.projectId, req.user!.claims.sub, true)) return res.status(403).json({ message: "Task access denied" });
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(String(req.body.amount))) return res.status(400).json({ message: "Invalid amount" });
      if (req.body.vendorId) {
        const vendors = await storage.getVendorsByProjectId(task.projectId);
        if (!vendors.some(vendor => vendor.id === req.body.vendorId)) return res.status(400).json({ message: "Vendor does not belong to this project" });
      }

      const data = insertTaskCostSchema.parse({
        taskId: req.params.taskId,
        description: req.body.description,
        amount: req.body.amount,
        vendorId: req.body.vendorId || null,
      });
      const cost = await storage.createTaskCost(data);
      res.json(cost);
    } catch (error) {
      console.error("Error adding task cost:", error);
      res.status(400).json({ message: "Failed to add task cost" });
    }
  });

  app.patch("/api/task-costs/:id", isAuthenticated, async (req, res) => {
    try {
      const existing = await storage.getTaskCost(req.params.id);
      const task = existing ? await storage.getTask(existing.taskId) : undefined;
      if (!task || !await canAccessProject(task.projectId, (req as AuthRequest).user!.claims.sub, true)) return res.status(403).json({ message: "Task access denied" });
      const data = insertTaskCostSchema.partial().omit({ taskId: true }).parse(req.body);
      if (data.amount != null && (!Number.isFinite(Number(data.amount)) || Number(data.amount) < 0)) return res.status(400).json({ message: "Invalid amount" });
      if (data.vendorId && !(await storage.getVendorsByProjectId(task.projectId)).some(vendor => vendor.id === data.vendorId)) return res.status(400).json({ message: "Invalid vendor" });
      const cost = await storage.updateTaskCost(req.params.id, data);
      res.json(cost);
    } catch (error) {
      console.error("Error updating task cost:", error);
      res.status(400).json({ message: "Failed to update task cost" });
    }
  });

  app.delete("/api/task-costs/:id", isAuthenticated, async (req, res) => {
    try {
      const cost = await storage.getTaskCost(req.params.id);
      if (!cost) {
        return res.status(404).json({ message: "Task cost not found" });
      }
      await storage.deleteTaskCost(cost.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting task cost:", error);
      res.status(400).json({ message: "Failed to delete task cost" });
    }
  });

  // Get ideas for a task
  app.get("/api/tasks/:taskId/ideas", isAuthenticated, async (req, res) => {
    try {
      const ideas = await storage.getIdeasByTaskId(req.params.taskId);
      const ideasWithVotes = await Promise.all(
        ideas.map(async (idea) => {
          const votes = await storage.getVotesByIdeaId(idea.id);
          const totalVotes = votes.reduce((sum, vote) => sum + vote.value, 0);
          return { ...idea, votes: totalVotes };
        })
      );
      res.json(ideasWithVotes);
    } catch (error) {
      console.error("Error fetching task ideas:", error);
      res.status(500).json({ message: "Failed to fetch task ideas" });
    }
  });

  // Idea routes
  app.get("/api/projects/:projectId/ideas", isAuthenticated, async (req, res) => {
    try {
      const ideas = await storage.getIdeasByProjectId(req.params.projectId);
      const ideasWithVotes = await Promise.all(
        ideas.map(async (idea) => {
          const votes = await storage.getVotesByIdeaId(idea.id);
          const totalVotes = votes.reduce((sum, vote) => sum + vote.value, 0);
          return { ...idea, votes: totalVotes };
        })
      );
      res.json(ideasWithVotes);
    } catch (error) {
      console.error("Error fetching ideas:", error);
      res.status(500).json({ message: "Failed to fetch ideas" });
    }
  });

  app.get("/api/projects/:projectId/verified-ideas", isAuthenticated, async (req, res) => {
    try {
      const ideas = await storage.getVerifiedIdeasByProjectId(req.params.projectId);
      const ideasWithVotes = await Promise.all(
        ideas.map(async (idea) => {
          const votes = await storage.getVotesByIdeaId(idea.id);
          const totalVotes = votes.reduce((sum, vote) => sum + vote.value, 0);
          return { ...idea, votes: totalVotes };
        })
      );
      res.json(ideasWithVotes);
    } catch (error) {
      console.error("Error fetching verified ideas:", error);
      res.status(500).json({ message: "Failed to fetch verified ideas" });
    }
  });

  app.post("/api/ideas", isAuthenticated, upload.array("images", 10), async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const imageUrls: string[] = [];

      // Handle scraped image URL if provided
      if (req.body.imageUrl) {
        imageUrls.push(req.body.imageUrl);
      }

      // Handle uploaded files
      if (req.files && Array.isArray(req.files)) {
        const totalBytes = req.files.reduce((sum, file) => sum + file.size, 0);
        const storageLimit = await checkStorageLimit(totalBytes);
        if (!storageLimit.allowed) {
          return res.status(403).json({ message: entitlementMessages.storageBytes(storageLimit.limit) });
        }
        for (const file of req.files) {
          const { url } = await storeUploadedAsset("ideas", file, {
            projectId: req.body.projectId,
            uploadedBy: userId,
          });
          imageUrls.push(url);
        }
      }

      const data = insertIdeaSchema.parse({
        ...req.body,
        rooms: req.body.rooms ? JSON.parse(req.body.rooms) : [],
        imageUrls: imageUrls.length > 0 ? imageUrls : null,
        createdById: userId,
      });
      
      if (data.isPublic === undefined && data.projectId) {
        const visibilitySettings = await storage.getVisibilitySettings(data.projectId);
        if (visibilitySettings) {
          data.isPublic = visibilitySettings.defaultNewItemsPublic;
        }
      }
      
      const idea = await storage.createIdea(data);
      res.json(idea);
    } catch (error) {
      console.error("Error creating idea:", error);
      res.status(400).json({ message: "Failed to create idea" });
    }
  });

  app.patch("/api/ideas/:id", isAuthenticated, upload.array("images", 10), async (req: AuthRequest, res) => {
    try {
      const existingIdea = await storage.getIdea(req.params.id);
      // Parse multipart form data - convert string values to proper types
      const updateData: any = { ...req.body };
      
      // Handle existing imageUrls from the request
      let imageUrls: string[] = [];
      if (updateData.existingImageUrls && typeof updateData.existingImageUrls === 'string') {
        try {
          imageUrls = JSON.parse(updateData.existingImageUrls);
        } catch {
          imageUrls = [];
        }
      }
      
      // Handle new scraped image URL if provided
      if (updateData.imageUrl) {
        imageUrls.push(updateData.imageUrl);
      }
      
      // Handle new uploaded files
      if (req.files && Array.isArray(req.files)) {
        const totalBytes = req.files.reduce((sum, file) => sum + file.size, 0);
        const storageLimit = await checkStorageLimit(totalBytes);
        if (!storageLimit.allowed) {
          return res.status(403).json({ message: entitlementMessages.storageBytes(storageLimit.limit) });
        }
        for (const file of req.files) {
          const { url } = await storeUploadedAsset("ideas", file, {
            projectId: existingIdea?.projectId,
            uploadedBy: req.user?.claims.sub,
          });
          imageUrls.push(url);
        }
      }
      
      // Update imageUrls if we have any
      if (imageUrls.length > 0 || Object.hasOwn(updateData, "existingImageUrls")) {
        updateData.imageUrls = imageUrls;
      }
      
      if (updateData.rooms && typeof updateData.rooms === 'string') {
        updateData.rooms = JSON.parse(updateData.rooms);
      }
      if (updateData.isPublic !== undefined) {
        updateData.isPublic = updateData.isPublic === 'true' || updateData.isPublic === true;
      }
      if (updateData.verified !== undefined) {
        updateData.verified = updateData.verified === 'true' || updateData.verified === true;
      }
      if (updateData.estimatedCost !== undefined && updateData.estimatedCost !== '') {
        updateData.estimatedCost = updateData.estimatedCost.toString();
      }
      if (updateData.actualCost !== undefined && updateData.actualCost !== '') {
        updateData.actualCost = updateData.actualCost.toString();
      }
      
      // Convert date strings to Date objects
      if (updateData.startDate && typeof updateData.startDate === 'string') {
        updateData.startDate = updateData.startDate ? new Date(updateData.startDate) : null;
      }
      if (updateData.endDate && typeof updateData.endDate === 'string') {
        updateData.endDate = updateData.endDate ? new Date(updateData.endDate) : null;
      }
      
      const data = insertIdeaSchema.partial().parse(updateData);
      const idea = await storage.updateIdea(req.params.id, data);
      res.json(idea);
    } catch (error) {
      console.error("Error updating idea:", error);
      res.status(400).json({ message: "Failed to update idea" });
    }
  });

  app.delete("/api/ideas/:id", isAuthenticated, async (req, res) => {
    try {
      const idea = await storage.getIdea(req.params.id);
      if (!idea) {
        return res.status(404).json({ message: "Idea not found" });
      }
      const rollbackAssets = await removeManagedAssets(idea.imageUrls ?? []);
      try {
        await storage.deleteIdea(idea.id);
      } catch (error) {
        await rollbackAssets();
        throw error;
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting idea:", error);
      res.status(400).json({ message: "Failed to delete idea" });
    }
  });

  app.patch("/api/ideas/:id/visibility", isAuthenticated, async (req, res) => {
    try {
      const { isPublic } = req.body;
      const idea = await storage.updateIdea(req.params.id, { isPublic });
      res.json(idea);
    } catch (error) {
      console.error("Error updating idea visibility:", error);
      res.status(400).json({ message: "Failed to update idea visibility" });
    }
  });

  app.get("/api/phases/:phaseId/ideas", isAuthenticated, async (req, res) => {
    try {
      const ideas = await storage.getIdeasByPhaseId(req.params.phaseId);
      res.json(ideas);
    } catch (error) {
      console.error("Error fetching ideas by phase:", error);
      res.status(500).json({ message: "Failed to fetch ideas" });
    }
  });

  app.post("/api/phases/:phaseId/ideas/bulk-visibility", isAuthenticated, async (req, res) => {
    try {
      const { isPublic } = req.body;
      const ideas = await storage.getIdeasByPhaseId(req.params.phaseId);
      
      const updatedIdeas = await Promise.all(
        ideas.map(idea => storage.updateIdea(idea.id, { isPublic }))
      );
      
      res.json(updatedIdeas);
    } catch (error) {
      console.error("Error bulk updating ideas visibility:", error);
      res.status(400).json({ message: "Failed to update ideas visibility" });
    }
  });

  // Vote routes
  app.post("/api/votes", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const idea = await storage.getIdea(String(req.body.ideaId));
      if (!idea) return res.status(404).json({ message: "Idea not found" });
      if (["approved", "rejected"].includes(String(idea.status).toLowerCase())) {
        return res.status(409).json({ message: "Voting is closed for this idea" });
      }
      const data = insertVoteSchema.parse({ ...req.body, userId });
      const vote = await storage.upsertVote(data);
      res.json(vote);
    } catch (error) {
      console.error("Error creating vote:", error);
      res.status(400).json({ message: "Failed to create vote" });
    }
  });

  app.delete("/api/votes/:ideaId", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const userId = req.user!.claims.sub;
      const idea = await storage.getIdea(req.params.ideaId);
      if (!idea) return res.status(404).json({ message: "Idea not found" });
      if (["approved", "rejected"].includes(String(idea.status).toLowerCase())) {
        return res.status(409).json({ message: "Voting is closed for this idea" });
      }
      await storage.deleteVote(req.params.ideaId, userId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting vote:", error);
      res.status(400).json({ message: "Failed to delete vote" });
    }
  });

  // Vendor routes
  app.get("/api/projects/:projectId/vendors", isAuthenticated, async (req, res) => {
    try {
      const { projectId } = req.params;
      // Validate projectId as UUID (simple regex) and not "None"
      if (
        !projectId ||
        projectId === "None" ||
        !/^[0-9a-fA-F-]{36}$/.test(projectId)
      ) {
        return res.status(400).json({ message: "Invalid projectId" });
      }
      const vendors = await storage.getVendorsByProjectId(projectId);
      res.json(vendors);
    } catch (error) {
      console.error("Error fetching vendors:", error);
      res.status(500).json({ message: "Failed to fetch vendors" });
    }
  });

  app.post("/api/vendors", isAuthenticated, async (req, res) => {
    try {
      const data = req.body;
      const vendor = await storage.createVendor(data);
      res.json(vendor);
    } catch (error) {
      console.error("Error creating vendor:", error);
      res.status(400).json({ message: "Failed to create vendor" });
    }
  });

  app.patch("/api/vendors/:id", isAuthenticated, async (req, res) => {
    try {
      const vendor = await storage.updateVendor(req.params.id, req.body);
      res.json(vendor);
    } catch (error) {
      console.error("Error updating vendor:", error);
      res.status(400).json({ message: "Failed to update vendor" });
    }
  });

  app.delete("/api/vendors/:id", isAuthenticated, async (req, res) => {
    try {
      await storage.deleteVendor(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting vendor:", error);
      res.status(400).json({ message: "Failed to delete vendor" });
    }
  });

  app.post("/api/vendors/:id/logo", isAuthenticated, upload.single("logo"), async (req: AuthRequest, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "Logo is required" });
      const vendor = await storage.getVendor(req.params.id);
      if (!vendor) return res.status(404).json({ message: "Vendor not found" });
      const storageLimit = await checkStorageLimit(req.file.size);
      if (!storageLimit.allowed) {
        return res.status(403).json({ message: entitlementMessages.storageBytes(storageLimit.limit) });
      }
      const uploaded = await storeUploadedAsset("vendors/logo", req.file, { projectId: vendor.projectId, uploadedBy: req.user?.claims.sub });
      const restoreOld = await removeManagedAssets([vendor.logoUrl], { replacing: true });
      try {
        res.json(await storage.updateVendor(vendor.id, { logoUrl: uploaded.url }));
      } catch (error) {
        await restoreOld();
        await removeManagedAssets([uploaded.url]);
        throw error;
      }
    } catch (error) {
      console.error("Error updating vendor logo:", error);
      res.status(400).json({ message: "Failed to update vendor logo" });
    }
  });

  app.get("/api/vendors/:id/costs", isAuthenticated, async (req: AuthRequest, res) => {
    try {
      const vendor = await storage.getVendor(req.params.id);
      if (!vendor) return res.status(404).json({ message: "Vendor not found" });
      if (!await canAccessProject(vendor.projectId, req.user!.claims.sub, false)) return res.status(403).json({ message: "Vendor access denied" });

      const [costs, tasks, phases] = await Promise.all([
        storage.getTaskCostsByVendorId(vendor.id),
        storage.getTasksByProjectId(vendor.projectId),
        storage.getPhasesByProjectId(vendor.projectId),
      ]);
      const tasksById = new Map(tasks.map((task) => [task.id, task]));
      const phasesById = new Map(phases.map((phase) => [phase.id, phase]));

      const phaseTotals = new Map<string, { phaseId: string; phaseName: string; total: number }>();
      let total = 0;
      for (const cost of costs) {
        const amount = Number(cost.amount) || 0;
        total += amount;
        const task = tasksById.get(cost.taskId);
        const phase = task ? phasesById.get(task.phaseId) : undefined;
        const phaseId = phase?.id ?? "unknown";
        const phaseName = phase?.name ?? "Other";
        const existing = phaseTotals.get(phaseId);
        if (existing) existing.total += amount;
        else phaseTotals.set(phaseId, { phaseId, phaseName, total: amount });
      }

      res.json({ total, phases: Array.from(phaseTotals.values()) });
    } catch (error) {
      console.error("Error fetching vendor costs:", error);
      res.status(500).json({ message: "Failed to fetch vendor costs" });
    }
  });

  // Floorplan room routes
  app.get("/api/projects/:projectId/floorplan-rooms", isAuthenticated, async (req, res) => {
    try {
      const project = await storage.getProject(req.params.projectId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const address = await storage.getAddress(project.addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const [addressRooms, projectRooms] = await Promise.all([
        storage.getAddressFloorplanRooms(project.addressId),
        storage.getFloorplanRoomsByProjectId(project.id),
      ]);

      const scope = project.useAddressFloorplan ? "address" : "project";

      const rooms =
        scope === "address" || (projectRooms.length === 0 && addressRooms.length > 0)
          ? addressRooms
          : projectRooms;
      const effectiveFloorplanUrl =
        scope === "address" ? address.floorplanUrl ?? null : project.floorplanUrl;

      res.json({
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
      res.status(500).json({ message: "Failed to fetch floorplan rooms" });
    }
  });

  app.post("/api/floorplan-rooms", isAuthenticated, async (req, res) => {
    try {
      const data = insertFloorplanRoomSchema.parse(req.body);

      const address = await storage.getAddress(data.addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      if (data.projectId) {
        const project = await storage.getProject(data.projectId);
        if (!project) {
          return res.status(404).json({ message: "Project not found" });
        }
        if (project.addressId !== data.addressId) {
          return res.status(400).json({ message: "Project does not belong to provided address" });
        }
      }

      const room = await storage.createFloorplanRoom({
        ...data,
        projectId: data.projectId ?? null,
      });
      res.json(room);
    } catch (error) {
      console.error("Error creating floorplan room:", error);
      res.status(400).json({ message: "Failed to create floorplan room" });
    }
  });

  app.patch("/api/floorplan-rooms/:id", isAuthenticated, async (req, res) => {
    try {
      const data = updateFloorplanRoomSchema.parse(req.body);
      const room = await storage.updateFloorplanRoom(req.params.id, data);
      res.json(room);
    } catch (error) {
      console.error("Error updating floorplan room:", error);
      res.status(400).json({ message: "Failed to update floorplan room" });
    }
  });

  app.delete("/api/floorplan-rooms/:id", isAuthenticated, async (req, res) => {
    try {
      await storage.deleteFloorplanRoom(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting floorplan room:", error);
      res.status(500).json({ message: "Failed to delete floorplan room" });
    }
  });

  // Cost item routes
  app.get("/api/phases/:phaseId/cost-items", isAuthenticated, async (req, res) => {
    try {
      const items = await storage.getCostItemsByPhaseId(req.params.phaseId);
      res.json(items);
    } catch (error) {
      console.error("Error fetching cost items:", error);
      res.status(500).json({ message: "Failed to fetch cost items" });
    }
  });

  app.post("/api/cost-items", isAuthenticated, async (req, res) => {
    try {
      const data = insertCostItemSchema.parse(req.body);
      const item = await storage.createCostItem(data);
      res.json(item);
    } catch (error) {
      console.error("Error creating cost item:", error);
      res.status(400).json({ message: "Failed to create cost item" });
    }
  });

  app.patch("/api/cost-items/:id", isAuthenticated, async (req, res) => {
    try {
      const existing = await storage.getCostItem(req.params.id);
      const phase = existing ? await storage.getPhase(existing.phaseId) : undefined;
      if (!phase || !await canAccessProject(phase.projectId, (req as AuthRequest).user!.claims.sub, true)) return res.status(403).json({ message: "Cost access denied" });
      const data = insertCostItemSchema.partial().omit({ phaseId: true }).parse(req.body);
      for (const value of [data.estimatedCost, data.actualCost]) {
        if (value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)) return res.status(400).json({ message: "Invalid amount" });
      }
      const item = await storage.updateCostItem(req.params.id, data);
      res.json(item);
    } catch (error) {
      console.error("Error updating cost item:", error);
      res.status(400).json({ message: "Failed to update cost item" });
    }
  });

  app.delete("/api/cost-items/:id", isAuthenticated, async (req, res) => {
    try {
      const existing = await storage.getCostItem(req.params.id);
      const phase = existing ? await storage.getPhase(existing.phaseId) : undefined;
      if (!phase || !await canAccessProject(phase.projectId, (req as AuthRequest).user!.claims.sub, true)) return res.status(403).json({ message: "Cost access denied" });
      await storage.deleteCostItem(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting cost item:", error);
      res.status(400).json({ message: "Failed to delete cost item" });
    }
  });

  app.delete("/api/floorplan-assets/:id", isAuthenticated, async (req, res) => {
    try {
      const asset = await storage.getFloorplanAsset(req.params.id);
      if (!asset) {
        return res.status(404).json({ message: "Floorplan asset not found" });
      }
      const rollbackAssets = await removeManagedAssets([asset.url]);
      try {
        await storage.deleteFloorplanAsset(asset.id);
      } catch (error) {
        await rollbackAssets();
        throw error;
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting floorplan asset:", error);
      res.status(500).json({ message: "Failed to delete floorplan asset" });
    }
  });

  // Upload floorplan image
  app.post("/api/upload/floorplan", isAuthenticated, upload.single("floorplan"), async (req: AuthRequest, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const addressId = (req.body.addressId as string | undefined)?.trim();
      if (!addressId) {
        return res.status(400).json({ message: "addressId is required" });
      }

      const address = await storage.getAddress(addressId);
      if (!address) {
        return res.status(404).json({ message: "Address not found" });
      }

      const storageLimit = await checkStorageLimit(req.file.size);
      if (!storageLimit.allowed) {
        return res.status(403).json({ message: entitlementMessages.storageBytes(storageLimit.limit) });
      }

      const label = (req.body.label as string | undefined)?.trim() || null;
      const projectId = (req.body.projectId as string | undefined)?.trim() || null;
      const { url } = await storeUploadedAsset("floorplans", req.file, {
        addressId,
        projectId,
        uploadedBy: req.user?.claims.sub,
      });

      const asset = await storage.createFloorplanAsset({
        addressId,
        projectId: projectId && projectId.length ? projectId : undefined,
        uploadedBy: req.user?.claims.sub,
        label: label && label.length ? label : undefined,
        url,
      });

      res.json({ url, asset });
    } catch (error) {
      console.error("Error uploading floorplan:", error);
      res.status(500).json({ message: "Failed to upload floorplan" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
