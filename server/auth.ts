import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as schema from "@database/schema";
import { db, dbDialect } from "./db";
import { nonEmpty, runtimeConfig } from "./config/runtime";
import { verifyTenantAccessToken } from "./services/tenant-oauth";

const AUTH_BASE_PATH = nonEmpty(process.env.BETTER_AUTH_BASE_PATH) ?? "/api/auth";
const API_PORT = nonEmpty(process.env.PORT) ?? "5000";
const BASE_URL_ENV =
  nonEmpty(process.env.BASE_URL) ??
  nonEmpty(process.env.APP_BASE_URL) ??
  nonEmpty(process.env.BETTER_AUTH_URL) ??
  nonEmpty(process.env.VITE_API_BASE_URL);
const DEFAULT_BASE_URL = BASE_URL_ENV ?? `http://localhost:${API_PORT}`;
const AUTH_SECRET =
  nonEmpty(process.env.AUTH_JWT_SECRET) ??
  nonEmpty(process.env.BETTER_AUTH_SECRET) ??
  "dev-secret-change-me";

// In `just dev`/`bun run dev`, the browser only ever visits the Vite dev
// server (CLIENT_ORIGIN, set by server/dev.ts) and Vite proxies /api through
// to this API server on a different internal port (DEFAULT_BASE_URL) — so
// requests arrive with an Origin header for the client port, not this one.
// Better-auth's default trustedOrigins is just [baseURL], which would reject
// every one of those as cross-origin. In production there's a single
// public origin and CLIENT_ORIGIN is unset, so this is a no-op there.
//
// EXTRA_TRUSTED_ORIGINS is how a tenant with a business-tier custom domain
// stays trusted on both hostnames at once: a comma-separated list of full
// origins (e.g. "https://renovations.example.com"), set on this Worker's
// bindings by the control plane (see settingsBindings in the RenoVote SaaS
// repo's src/lib/instance-settings.ts) whenever that domain is active. The
// tenant's subdomain — DEFAULT_BASE_URL — is never removed from this list
// just because a custom domain was added, since it keeps working as a
// fallback by design.
const extraTrustedOrigins = (nonEmpty(process.env.EXTRA_TRUSTED_ORIGINS) ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const trustedOrigins = [
  DEFAULT_BASE_URL,
  nonEmpty(process.env.CLIENT_ORIGIN),
  ...extraTrustedOrigins,
].filter((origin): origin is string => Boolean(origin));

// A production run using the dev fallback secret would silently make every
// session token forgeable — refuse to start instead. This also catches the
// case where a Workers deployment's env/secrets didn't actually reach
// process.env (e.g. nodejs_compat_populate_process_env not enabled): the
// symptom would otherwise be a silently-broken deploy, not a startup error.
if (AUTH_SECRET === "dev-secret-change-me" && process.env.NODE_ENV === "production") {
  throw new Error(
    "AUTH_JWT_SECRET (or BETTER_AUTH_SECRET) is not set. Refusing to start in production with the dev fallback auth secret.",
  );
}

const adapterProvider = dbDialect === "postgres" ? "pg" : "sqlite";

export const auth = betterAuth({
  appName: process.env.APP_NAME ?? "RenoVote",
  secret: AUTH_SECRET,
  baseURL: DEFAULT_BASE_URL,
  basePath: AUTH_BASE_PATH,
  trustedOrigins,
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
        fieldName: "firstName",
        returned: true,
        input: true,
      },
      lastName: {
        type: "string",
        required: false,
        fieldName: "lastName",
        returned: true,
        input: true,
      },
      profileImageUrl: {
        type: "string",
        required: false,
        fieldName: "profileImageUrl",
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
              authorizationUrl: runtimeConfig.oauth.authorizationUrl,
              tokenUrl: runtimeConfig.oauth.tokenUrl,
              userInfoUrl: runtimeConfig.oauth.userInfoUrl,
              scopes: ["openid", "profile", "email"],
              pkce: true,
              // JIT provisioning is the only way a commercial tenant gets a
              // new local user — the email/password sign-up route is
              // disabled entirely (see server/http/routes/auth-session.ts).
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
