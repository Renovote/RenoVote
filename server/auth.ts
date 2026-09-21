import type { Express, Request, RequestHandler, Response } from "express";
import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import type { AuthSession, User } from "@database/schema";
import * as schema from "@database/schema";
import { db, dbDialect } from "./db";
import { runtimeConfig } from "./config/runtime";
import { verifyTenantAccessToken } from "./services/tenant-oauth";

const DEFAULT_USER_ID = process.env.DEFAULT_USER_ID ?? "demo-user";
const DEFAULT_TENANT_ID =
  process.env.DEFAULT_TENANT_ID ?? "demo-tenant";
const TENANT_HEADER =
  process.env.TENANT_HEADER_NAME ?? "X-Tenant-ID";
const USER_HEADER =
  process.env.USER_HEADER_NAME ?? "X-User-ID";
const DEV_AUTOLOGIN_ENABLED =
  process.env.AUTH_DEV_AUTOLOGIN === "true";

export const DEV_LOGOUT_COOKIE_NAME = "rv_dev_auth_disabled";
const DEV_LOGOUT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24;

const AUTH_BASE_PATH = process.env.BETTER_AUTH_BASE_PATH ?? "/api/auth";
const API_PORT = process.env.PORT ?? "5000";
const BASE_URL_ENV =
  process.env.BASE_URL ??
  process.env.APP_BASE_URL ??
  process.env.BETTER_AUTH_URL ??
  process.env.VITE_API_BASE_URL;
const DEFAULT_BASE_URL = BASE_URL_ENV ?? `http://localhost:${API_PORT}`;
const AUTH_SECRET =
  process.env.AUTH_JWT_SECRET ??
  process.env.BETTER_AUTH_SECRET ??
  "dev-secret-change-me";

const adapterProvider = dbDialect === "postgres" ? "pg" : "sqlite";

export const auth = betterAuth({
  appName: process.env.APP_NAME ?? "RenoVote",
  secret: AUTH_SECRET,
  baseURL: DEFAULT_BASE_URL,
  basePath: AUTH_BASE_PATH,
  database: drizzleAdapter(db, {
    schema,
    provider: adapterProvider,
    usePlural: false,
    camelCase: true,
  }),
  emailAndPassword: {
    enabled: true,
  },
  user: {
    modelName: "users",
    fields: {
      name: "name",
      email: "email",
      emailVerified: "emailVerified",
      image: "profileImageUrl",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
    additionalFields: {
      firstName: {
        type: "string",
        required: false,
        fieldName: "first_name",
        returned: true,
        input: true,
      },
      lastName: {
        type: "string",
        required: false,
        fieldName: "last_name",
        returned: true,
        input: true,
      },
      profileImageUrl: {
        type: "string",
        required: false,
        fieldName: "profile_image_url",
        returned: true,
        input: true,
      },
    },
  },
  session: {
    modelName: "authSessions",
    fields: {
      expiresAt: "expiresAt",
      token: "token",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
      userId: "userId",
      ipAddress: "ipAddress",
      userAgent: "userAgent",
    },
  },
  account: {
    modelName: "authAccounts",
    fields: {
      accountId: "accountId",
      providerId: "providerId",
      userId: "userId",
      accessToken: "accessToken",
      refreshToken: "refreshToken",
      idToken: "idToken",
      accessTokenExpiresAt: "accessTokenExpiresAt",
      refreshTokenExpiresAt: "refreshTokenExpiresAt",
      scope: "scope",
      password: "password",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
  verification: {
    modelName: "authVerifications",
    fields: {
      identifier: "identifier",
      value: "value",
      expiresAt: "expiresAt",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
  plugins: runtimeConfig.oauthConfigured
    ? [
        genericOAuth({
          config: [
            {
              providerId: "openstarterkit",
              clientId: runtimeConfig.oauth.clientId!,
              clientSecret: runtimeConfig.oauth.clientSecret!,
              discoveryUrl: runtimeConfig.oauth.discoveryUrl,
              scopes: ["openid", "profile", "email"],
              pkce: true,
              // JIT provisioning is the only way a commercial tenant gets a
              // new local user — the email/password sign-up route is
              // disabled entirely (see routes.ts).
              disableImplicitSignUp: false,
              // Tenant isolation happens here rather than by trusting a
              // claim in the token: we call back to openstarterkit.dev to
              // confirm the token is genuinely scoped to OAUTH_TENANT_ID.
              // Fails closed — see services/tenant-oauth.ts.
              getUserInfo: async (tokens) => {
                if (!tokens.accessToken) return null;
                const profile = await verifyTenantAccessToken(tokens.accessToken);
                if (!profile) return null;
                return {
                  id: profile.id,
                  email: profile.email,
                  name: profile.name,
                  image: profile.image,
                  emailVerified: profile.emailVerified ?? true,
                };
              },
            },
          ],
        }),
      ]
    : [],
});

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  firstName?: string | null;
  lastName?: string | null;
  profileImageUrl?: string | null;
  claims: {
    sub: string;
    tenant_id: string;
  };
  tenantId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  tenantId?: string;
  session?: Pick<AuthSession, "token" | "expiresAt" | "userId">;
}

function appendSetCookie(res: Response, value: string): void {
  const existing = res.getHeader("set-cookie");
  if (!existing) {
    res.setHeader("set-cookie", value);
    return;
  }

  if (Array.isArray(existing)) {
    res.setHeader("set-cookie", [...existing, value]);
  } else {
    res.setHeader("set-cookie", [existing.toString(), value]);
  }
}

function hasDevLogoutFlag(req: Request): boolean {
  const cookieHeader = req.headers.cookie ?? "";
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .some((chunk) => chunk.startsWith(`${DEV_LOGOUT_COOKIE_NAME}=`));
}

export function markDevFallbackDisabled(res: Response): void {
  appendSetCookie(
    res,
    `${DEV_LOGOUT_COOKIE_NAME}=true; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DEV_LOGOUT_COOKIE_MAX_AGE_SECONDS}`,
  );
}

function clearDevFallbackDisabled(res: Response): void {
  appendSetCookie(
    res,
    `${DEV_LOGOUT_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
}

function attachUser(req: Request, user: AuthenticatedUser): void {
  const authReq = req as AuthenticatedRequest;
  authReq.user = user;
  authReq.tenantId = user.tenantId;
}

function resolveTenantId(
  req: Request,
  user?: Partial<User> & { id?: string },
): string {
  const headerTenant = req.header(TENANT_HEADER)?.trim();
  if (headerTenant) {
    return headerTenant;
  }
  const userTenant =
    typeof (user as any)?.tenantId === "string"
      ? (user as any).tenantId.trim()
      : undefined;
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

function resolveFallbackUser(req: Request): AuthenticatedUser | null {
  const headerUserId = req.header(USER_HEADER);
  if (!headerUserId) {
    if (!DEV_AUTOLOGIN_ENABLED || hasDevLogoutFlag(req)) {
      return null;
    }
  }

  const userId = (headerUserId ?? DEFAULT_USER_ID)?.trim();
  if (!userId) {
    return null;
  }
  const tenantId = resolveTenantId(req, { id: userId });
  return {
    id: userId,
    email: "",
    name: userId,
    emailVerified: false,
    firstName: null,
    lastName: null,
    profileImageUrl: null,
    claims: {
      sub: userId,
      tenant_id: tenantId,
    },
    tenantId,
  };
}

async function hydrateRequestWithSession(
  req: Request,
  res: Response,
): Promise<void> {
  const authReq = req as AuthenticatedRequest;
  if (authReq.user) {
    return;
  }

  try {
    const result = await auth.api.getSession({
      headers: fromNodeHeaders(
        req.headers as Record<string, string | string[] | undefined>,
      ),
      returnHeaders: true,
    });

    if (result) {
      const maybeHeaders = (result as any).headers as Headers | undefined;
      if (maybeHeaders && typeof (maybeHeaders as any).getSetCookie === "function") {
        const setCookieValues = (maybeHeaders as any).getSetCookie() as string[];
        if (setCookieValues.length) {
          setCookieValues.forEach((value) => appendSetCookie(res, value));
        }
      }

      const payload = (result as any).response ?? result;
      if (payload?.session && payload?.user) {
        const tenantId = resolveTenantId(req, payload.user);
        attachUser(req, {
          id: payload.user.id,
          email: payload.user.email,
          name: payload.user.name,
          emailVerified: payload.user.emailVerified,
          firstName: payload.user.firstName ?? null,
          lastName: payload.user.lastName ?? null,
          profileImageUrl:
            payload.user.profileImageUrl ?? payload.user.image ?? null,
          claims: {
            sub: payload.user.id,
            tenant_id: tenantId,
          },
          tenantId,
        });
        authReq.session = {
          token: payload.session.token,
          expiresAt: payload.session.expiresAt,
          userId: payload.session.userId,
        };
        clearDevFallbackDisabled(res);
        return;
      }
    }
  } catch (error) {
    // Non-fatal: fall back to header-based auth in development scenarios.
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[auth] Failed to hydrate session from BetterAuth, falling back to header auth:",
        error,
      );
    }
  }

  const fallbackUser = resolveFallbackUser(req);
  if (fallbackUser) {
    attachUser(req, fallbackUser);
  }
}

export async function setupAuth(app: Express): Promise<void> {
  const handler = toNodeHandler(auth);

  const bypassPrefixes = ["/user"];

  app.use(AUTH_BASE_PATH, async (req, res, next) => {
    const subPath = req.path || "";
    const shouldBypass = bypassPrefixes.some(
      (prefix) => subPath === prefix || subPath.startsWith(`${prefix}/`),
    );
    if (shouldBypass) {
      await hydrateRequestWithSession(req, res);
      return next();
    }

    handler(req, res);
  });

  app.use(async (req, res, next) => {
    if (req.path.startsWith(AUTH_BASE_PATH)) {
      return next();
    }

    await hydrateRequestWithSession(req, res);
    next();
  });
}

export const isAuthenticated: RequestHandler = (req, res, next) => {
  const authReq = req as AuthenticatedRequest;

  if (!authReq.user) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  next();
};
