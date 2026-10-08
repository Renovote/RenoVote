import { Hono } from "hono";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { constantTimeEqual, hashPassword } from "better-auth/crypto";
import { auth } from "../../auth";
import { db } from "../../db";
import { storage } from "../../storage";
import { isSelfHost, nonEmpty, runtimeConfig } from "../../config/runtime";
import { seedSampleProjectContent } from "../../sampleProjectContent";
import { getEntitlements } from "../../entitlements";
import {
  AUTH_BASE_PATH,
  markDevFallbackDisabled,
  requireAuth,
  type AuthVariables,
} from "../middleware/auth";

const authContext = await auth.$context;
const sessionTokenCookieName = authContext.authCookies.sessionToken.name;

async function appendSetCookiesFromResult(c: import("hono").Context, result: unknown): Promise<void> {
  const maybeHeaders = (result as any)?.headers as Headers | undefined;
  if (maybeHeaders && typeof (maybeHeaders as any).getSetCookie === "function") {
    const values = (maybeHeaders as any).getSetCookie() as string[];
    values.forEach((value) => c.header("set-cookie", value, { append: true }));
  }
}

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

// Only profile fields are self-editable; email, emailVerified and id are
// owned by the auth layer and must never come from the request body.
const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    firstName: z.string().trim().max(100).nullable(),
    lastName: z.string().trim().max(100).nullable(),
    profileImageUrl: z.string().max(2048).nullable(),
    preferredCurrency: z.string().length(3),
    // null clears the choice, so the plan default applies again.
    imageCompression: z.boolean().nullable(),
  })
  .partial()
  .strip();

// The profile as the client sees it: imageCompression is always a concrete
// on/off (the person's choice, else the plan default) so the browser never has
// to know about plans. sqlite-family drivers hand booleans back as 0/1.
function withEffectiveSettings<T extends { imageCompression?: unknown }>(user: T): T & { imageCompression: boolean } {
  const chosen = user.imageCompression;
  return { ...user, imageCompression: chosen == null ? getEntitlements().imageCompressionDefault : Boolean(chosen) };
}

const authSessionRoutes = new Hono<{ Variables: AuthVariables }>();

authSessionRoutes.post("/api/auth/sign-out", async (c) => {
  const cookieHeader = c.req.raw.headers.get("cookie") ?? "";
  const hasSessionCookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .some((chunk) => chunk.startsWith(`${sessionTokenCookieName}=`));

  if (!hasSessionCookie) {
    markDevFallbackDisabled(c);
    return c.json({ success: true });
  }

  try {
    const result = await auth.api.signOut({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });

    await appendSetCookiesFromResult(c, result);
    markDevFallbackDisabled(c);

    const payload = (result as any)?.response ?? result;
    if (payload && typeof payload === "object" && "success" in payload) {
      return c.json(payload as Record<string, unknown>);
    }
    return c.json({ success: true });
  } catch (error: any) {
    const message: string | undefined =
      error?.message || error?.cause?.message || error?.data?.message;
    const isMissingSession = Boolean(
      message && message.toLowerCase().includes("failed to get session"),
    );

    if (isMissingSession) {
      markDevFallbackDisabled(c);
      return c.json({ success: true, fallback: true });
    }

    console.error("BetterAuth sign-out failed:", error);
    return c.json({ message: "Failed to sign out" }, 400);
  }
});

authSessionRoutes.post(`${AUTH_BASE_PATH}/sign-up/email`, (c) =>
  c.json({ message: "Sign-ups require a valid project invitation." }, 403),
);

// Lockout recovery escape hatch for commercial tenants: presenting the one
// configured SYSTEM_BACKUP_TOKEN signs in as this tenant's existing owner
// account. It can never create a user — it only ever authenticates
// DEFAULT_USER_ID via BetterAuth's own real sign-in path (a fresh one-time
// credential is minted for that single call), so there's no custom session
// format to get wrong and no way to conjure up a new account with it.
authSessionRoutes.post("/api/auth/backup-login", async (c) => {
  if (isSelfHost || !runtimeConfig.systemBackupToken) {
    return c.json({ message: "Not found" }, 404);
  }

  const body = await readJsonBody(c);
  const provided = typeof body?.token === "string" ? body.token : "";
  const configured = runtimeConfig.systemBackupToken;
  const matches =
    provided.length > 0 &&
    constantTimeEqual(Buffer.from(provided, "utf8"), Buffer.from(configured, "utf8"));
  if (!matches) {
    return c.json({ message: "Invalid backup token" }, 401);
  }

  try {
    const ownerId = nonEmpty(process.env.DEFAULT_USER_ID) ?? "demo-user";
    const owner = await storage.getUser(ownerId);
    if (!owner) {
      return c.json({ message: "Backup login failed" }, 500);
    }

    console.warn(`[backup-login] System backup token used to sign in as ${owner.email} (${owner.id}).`);

    const oneTimePassword = randomBytes(32).toString("hex");
    const hashed = await hashPassword(oneTimePassword);
    await storage.upsertCredentialAccount(owner.id, hashed);

    const signInResult = await auth.api.signInEmail({
      headers: c.req.raw.headers,
      returnHeaders: true,
      body: { email: owner.email, password: oneTimePassword, rememberMe: false },
    });

    await appendSetCookiesFromResult(c, signInResult);

    return c.json({ success: true });
  } catch (error) {
    console.error("Backup login failed:", error);
    return c.json({ message: "Backup login failed" }, 500);
  }
});

authSessionRoutes.get("/api/session/status", (c) => {
  const user = c.get("user");
  const features = {
    emailTemplates: isSelfHost,
    billing: !isSelfHost,
    billingUrl: runtimeConfig.billingPortalUrl,
    // Lets LoginPage show/hide "Continue with your account" without ever
    // guessing: a selfhost instance (or one whose OAuth env vars aren't all
    // three set - see oauthConfigured in config/runtime.ts) has no
    // openstarterkit.dev tenant to authenticate against at all, and offering
    // the button there would be a dead end on click.
    oauth: runtimeConfig.oauthConfigured,
    // The in-app Help panel (served by the control plane in an iframe). helpUrl is the
    // public origin only; the signing key behind /api/help/token never leaves the server.
    help: runtimeConfig.help.enabled,
    ...(runtimeConfig.help.enabled ? { helpUrl: runtimeConfig.help.url } : {}),
  };
  if (!user) {
    return c.json({ authenticated: false, features });
  }

  return c.json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      tenantId: user.tenantId,
    },
    session: c.get("session") ?? null,
    features,
  });
});

authSessionRoutes.get("/api/auth/user", requireAuth, async (c) => {
  try {
    const user = c.get("user")!;
    const userId = user.claims.sub;
    let dbUser = await storage.getUser(userId);

    if (!dbUser) {
      const displayName = user.name?.trim() || user.email;
      const [firstFromName, ...restFromName] = displayName.split(/\s+/);
      const derivedFirstName = user.firstName?.trim() || firstFromName || displayName;
      const derivedLastNameValue = user.lastName?.trim() || restFromName.join(" ").trim();

      dbUser = await storage.upsertUser({
        id: user.id,
        email: user.email,
        firstName: derivedFirstName,
        lastName: derivedLastNameValue?.length ? derivedLastNameValue : undefined,
        name: displayName,
        emailVerified: user.emailVerified ?? false,
        profileImageUrl: user.profileImageUrl ?? undefined,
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

      // The address above is real scaffolding a brand-new account needs -
      // ProjectsPage's own routing hangs a project off an address, so
      // something has to exist for "Create Your First Project" to attach
      // to. A fictional "Ice House Renovation" project with a full fake
      // budget/tasks/photo history is a different thing entirely: fine for
      // a demo/selfhost install trying the product out, not for a real
      // paying customer's own tenant. Confirmed by hand: a genuinely fresh
      // commercial account was landing on a project it never asked for
      // instead of the empty state ProjectsPage already has for this exact
      // case ("Create your first renovation project to get started!").
      if (runtimeConfig.deploymentMode !== "commercial") {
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
    }

    return c.json(withEffectiveSettings(dbUser));
  } catch (error) {
    console.error("Error fetching user:", error);
    return c.json({ message: "Failed to fetch user" }, 500);
  }
});

authSessionRoutes.patch("/api/auth/user", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const parsed = updateProfileSchema.safeParse(await readJsonBody(c));
    if (!parsed.success) {
      return c.json({ message: "Invalid profile update" }, 400);
    }
    const user = await storage.updateUser(userId, parsed.data);
    return c.json(withEffectiveSettings(user));
  } catch (error) {
    console.error("Error updating user:", error);
    return c.json({ message: "Failed to update user" }, 500);
  }
});

// Navigation-report and health routes stay in ./assets-health; this file is
// specifically the auth/session group.

export default authSessionRoutes;
