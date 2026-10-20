import type { Context, MiddlewareHandler } from "hono";
import { auth, type AuthenticatedUser } from "../../auth";
import { isDemoProfile, nonEmpty } from "../../config/runtime";
import { storage } from "../../storage";
import { SANDBOX_COOKIE, readCookie, sandboxCookie, verifySandboxToken } from "../../config/demo-sandbox-policy";
import { createSandbox, demoSecret } from "../../services/demo-sandbox";
import { isBotUserAgent } from "../../config/bot-agents";

// Hono port of the Express-facing half of server/auth.ts (setupAuth,
// isAuthenticated, attachUser, appendSetCookie, hydrateRequestWithSession,
// resolveFallbackUser). The `auth` instance and pure logic that operates on
// headers, not on Express req/res, is reused as-is from ../../auth — only the
// req/res plumbing changes here, to Hono's Context.

const DEFAULT_USER_ID = nonEmpty(process.env.DEFAULT_USER_ID) ?? "demo-user";
const DEFAULT_TENANT_ID = nonEmpty(process.env.DEFAULT_TENANT_ID) ?? "demo-tenant";
const TENANT_HEADER = nonEmpty(process.env.TENANT_HEADER_NAME) ?? "X-Tenant-ID";
const USER_HEADER = nonEmpty(process.env.USER_HEADER_NAME) ?? "X-User-ID";
const DEV_AUTOLOGIN_ENABLED = process.env.AUTH_DEV_AUTOLOGIN === "true";
// Header identity is only honored behind a proxy that sets/strips it, so it
// must be opted into explicitly (or via the dev autologin flag).
const TRUST_USER_HEADER = DEV_AUTOLOGIN_ENABLED || process.env.TRUST_USER_HEADER === "true";

export const DEV_LOGOUT_COOKIE_NAME = "rv_dev_auth_disabled";
const DEV_LOGOUT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24;

export const AUTH_BASE_PATH = nonEmpty(process.env.BETTER_AUTH_BASE_PATH) ?? "/api/auth";

export interface AuthVariables {
  user?: AuthenticatedUser;
  tenantId?: string;
  session?: { token: string; expiresAt: Date; userId: string };
  requestId?: string;
}

export type AuthContext = Context<{ Variables: AuthVariables }>;

export function markDevFallbackDisabled(c: Context): void {
  c.header(
    "set-cookie",
    `${DEV_LOGOUT_COOKIE_NAME}=true; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DEV_LOGOUT_COOKIE_MAX_AGE_SECONDS}`,
    { append: true },
  );
}

function clearDevFallbackDisabled(c: Context): void {
  c.header(
    "set-cookie",
    `${DEV_LOGOUT_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    { append: true },
  );
}

function hasDevLogoutFlag(headers: Headers): boolean {
  const cookieHeader = headers.get("cookie") ?? "";
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .some((chunk) => chunk.startsWith(`${DEV_LOGOUT_COOKIE_NAME}=`));
}

function resolveTenantId(headers: Headers, user?: Partial<{ id: string; tenantId: string }>): string {
  const headerTenant = headers.get(TENANT_HEADER)?.trim();
  if (headerTenant) {
    return headerTenant;
  }
  const userTenant = user?.tenantId?.trim();
  if (userTenant) {
    return userTenant;
  }
  if (DEFAULT_TENANT_ID) {
    return DEFAULT_TENANT_ID;
  }
  if (user?.id) {
    return user.id;
  }
  return DEFAULT_USER_ID;
}

function resolveFallbackUser(headers: Headers): AuthenticatedUser | null {
  if (!TRUST_USER_HEADER) {
    return null;
  }
  const headerUserId = headers.get(USER_HEADER);
  if (!headerUserId) {
    if (!DEV_AUTOLOGIN_ENABLED || hasDevLogoutFlag(headers)) {
      return null;
    }
  }

  const userId = (headerUserId ?? DEFAULT_USER_ID)?.trim();
  if (!userId) {
    return null;
  }
  const tenantId = resolveTenantId(headers, { id: userId });
  return {
    id: userId,
    email: "",
    name: userId,
    emailVerified: false,
    firstName: null,
    lastName: null,
    profileImageUrl: null,
    claims: { sub: userId, tenant_id: tenantId },
    tenantId,
  };
}

const SHARED_USER_CACHE_MS = 30_000;
let sharedUserCache: { user: AuthenticatedUser; at: number } | null = null;

export function toAuthenticatedUser(row: { id: string; email?: string | null; name?: string | null; firstName?: string | null; lastName?: string | null; profileImageUrl?: string | null }, headers: Headers): AuthenticatedUser {
  const tenantId = resolveTenantId(headers, { id: row.id });
  return {
    id: row.id,
    email: row.email ?? "",
    name: row.name ?? row.email ?? row.id,
    emailVerified: true,
    firstName: row.firstName ?? null,
    lastName: row.lastName ?? null,
    profileImageUrl: row.profileImageUrl ?? null,
    claims: { sub: row.id, tenant_id: tenantId },
    tenantId,
  };
}

/** The shared demo account, read-only: what anyone without a copy sees. Cached briefly, since this runs on every API request. */
async function resolveSharedDemoUser(headers: Headers): Promise<AuthenticatedUser | null> {
  if (sharedUserCache && Date.now() - sharedUserCache.at < SHARED_USER_CACHE_MS) return sharedUserCache.user;
  const row = await storage.getUser(DEFAULT_USER_ID);
  if (!row) return null;
  const user = toAuthenticatedUser(row, headers);
  sharedUserCache = { user, at: Date.now() };
  return user;
}

/**
 * The public demo has no login. Who a visitor is comes from their cookie:
 *
 * 1. A valid, unexpired cookie for a copy that still exists: that copy's owner.
 * 2. No such cookie, and the visitor is asking for a copy (POST /api/demo/start,
 *    which the app calls when the status read says it has none): make them a
 *    copy and set the cookie. Only here, so a crawler fetching a data route gets
 *    the shared view and does not cost a copy per request, and a GET never
 *    changes anything. The caps in createSandbox bound the rest.
 *    A known crawler or agent (config/bot-agents.ts) is never given a copy, even
 *    here: it would use up the capped copies real visitors need.
 * 3. Otherwise, or when a cap is hit: the shared demo account, read-only.
 */
async function resolveDemoViewer(c: Context): Promise<AuthenticatedUser | null> {
  const headers = c.req.raw.headers;
  const now = Date.now();

  const token = verifySandboxToken(readCookie(headers.get("cookie"), SANDBOX_COOKIE), demoSecret(), now);
  if (token) {
    const row = await storage.getUser(token.userId);
    if (row) return toAuthenticatedUser(row, headers);
  }

  if (c.req.method === "POST" && new URL(c.req.url).pathname === "/api/demo/start" && !isBotUserAgent(headers.get("user-agent"))) {
    const created = await createSandbox(now);
    if (created.ok) {
      const row = await storage.getUser(created.userId);
      if (row) {
        const secure = new URL(c.req.url).protocol === "https:";
        c.header("set-cookie", sandboxCookie(created.token, created.expiresAt, now, secure), { append: true });
        return toAuthenticatedUser(row, headers);
      }
    }
  }
  return resolveSharedDemoUser(headers);
}

function appendSetCookies(c: Context, headers: Headers | undefined): void {
  if (headers && typeof (headers as any).getSetCookie === "function") {
    const values = (headers as any).getSetCookie() as string[];
    values.forEach((value) => c.header("set-cookie", value, { append: true }));
  }
}

/**
 * Requests the server makes to itself on someone's behalf (the MCP route running a
 * tool as the token's owner). Keyed by the Request object, so nothing arriving over
 * the network can claim to be one: only code in this process can add to it.
 */
const internalIdentities = new WeakMap<Request, AuthenticatedUser>();

export function runAsUser(request: Request, user: AuthenticatedUser): Request {
  internalIdentities.set(request, user);
  return request;
}

/**
 * Runs on every request outside AUTH_BASE_PATH to populate c.var.user before
 * route handlers run — the Hono equivalent of server/auth.ts's global
 * hydrateRequestWithSession middleware.
 */
export const hydrateSession: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  const internal = internalIdentities.get(c.req.raw);
  if (internal) {
    c.set("user", internal);
    await next();
    return;
  }
  if (isDemoProfile) {
    // No sessions exist in the demo, so there is nothing to look up and a
    // stray cookie from anywhere must not be believed.
    const viewer = await resolveDemoViewer(c);
    if (viewer) c.set("user", viewer);
    await next();
    return;
  }
  try {
    const result = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });

    if (result) {
      appendSetCookies(c, (result as any).headers as Headers | undefined);

      const payload = (result as any).response ?? result;
      if (payload?.session && payload?.user) {
        const tenantId = resolveTenantId(c.req.raw.headers, payload.user);
        c.set("user", {
          id: payload.user.id,
          email: payload.user.email,
          name: payload.user.name,
          emailVerified: payload.user.emailVerified,
          firstName: payload.user.firstName ?? null,
          lastName: payload.user.lastName ?? null,
          profileImageUrl: payload.user.profileImageUrl ?? payload.user.image ?? null,
          claims: { sub: payload.user.id, tenant_id: tenantId },
          tenantId,
        });
        c.set("session", {
          token: payload.session.token,
          expiresAt: payload.session.expiresAt,
          userId: payload.session.userId,
        });
        clearDevFallbackDisabled(c);
        await next();
        return;
      }
    }
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[auth] Failed to hydrate session from BetterAuth, falling back to header auth:",
        error,
      );
    }
  }

  const fallbackUser = resolveFallbackUser(c.req.raw.headers) ?? (await (isDemoProfile ? resolveDemoViewer(c) : null));
  if (fallbackUser) {
    c.set("user", fallbackUser);
  }
  await next();
};

export const requireAuth: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  if (!c.get("user")) {
    return c.json({ message: "Unauthorized" }, 401);
  }
  await next();
};

/**
 * Mounts better-auth's own Fetch-API handler at AUTH_BASE_PATH, with the
 * same "/user" bypass Express used (server/auth.ts's setupAuth): requests to
 * `${AUTH_BASE_PATH}/user*` skip straight to session hydration instead of
 * being handled by better-auth itself.
 */
export function isAuthBypassPath(pathname: string): boolean {
  const subPath = pathname.slice(AUTH_BASE_PATH.length) || "/";
  return subPath === "/user" || subPath.startsWith("/user/");
}
