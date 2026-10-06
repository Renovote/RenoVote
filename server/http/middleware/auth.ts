import type { Context, MiddlewareHandler } from "hono";
import { auth, type AuthenticatedUser } from "../../auth";
import { nonEmpty } from "../../config/runtime";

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

function appendSetCookies(c: Context, headers: Headers | undefined): void {
  if (headers && typeof (headers as any).getSetCookie === "function") {
    const values = (headers as any).getSetCookie() as string[];
    values.forEach((value) => c.header("set-cookie", value, { append: true }));
  }
}

/**
 * Runs on every request outside AUTH_BASE_PATH to populate c.var.user before
 * route handlers run — the Hono equivalent of server/auth.ts's global
 * hydrateRequestWithSession middleware.
 */
export const hydrateSession: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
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

  const fallbackUser = resolveFallbackUser(c.req.raw.headers);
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
