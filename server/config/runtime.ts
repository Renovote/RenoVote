import path from "node:path";
import { PLAN_TIERS, isPlanTier, type PlanTier } from "../../contracts/entitlements";
import { resolveHelpConfig, resolveHelpMcpConfig } from "./help";

export type DatabaseProvider = "libsql" | "postgres" | "d1";
export type AssetStorageProvider = "local" | "s3" | "r2";
export type DeploymentMode = "commercial" | "selfhost";
// Small occasional uploads; links remain the primary video source.
export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024;

// Exported for reuse anywhere else that reads process.env directly (e.g.
// server/auth.ts) — on Cloudflare Workers, an env var that's merely unset in
// wrangler.toml can come back as "" rather than undefined depending on how
// it's populated, and a bare `??` chain treats "" as present, which is how
// server/auth.ts's baseURL ended up empty and crashed better-auth's own URL
// parsing at construction time. Normalizing here catches that everywhere.
export function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function inferDatabaseProvider(url: string): DatabaseProvider {
  return url.startsWith("postgres:") || url.startsWith("postgresql:")
    ? "postgres"
    : "libsql";
}

function affiliateLookupUrl(): string | null {
  const configured = nonEmpty(process.env.RENOVOTE_AFFILIATE_LOOKUP_URL);
  if (configured?.toLowerCase() === "off") return null;
  return configured ?? "https://renovote.com/api/affiliate/lookup";
}

const configuredDeploymentMode = nonEmpty(process.env.DEPLOYMENT_MODE)?.toLowerCase();
if (configuredDeploymentMode && configuredDeploymentMode !== "commercial" && configuredDeploymentMode !== "selfhost") {
  throw new Error("DEPLOYMENT_MODE must be commercial or selfhost.");
}
// Commercial (our hosted SaaS) is the default run type; self-hosters opt in explicitly.
const deploymentMode: DeploymentMode = configuredDeploymentMode === "selfhost" ? "selfhost" : "commercial";

export type SeedProfile = "default" | "demo";
const configuredSeedProfile = nonEmpty(process.env.SEED_PROFILE)?.toLowerCase();
if (configuredSeedProfile && configuredSeedProfile !== "default" && configuredSeedProfile !== "demo") {
  throw new Error("SEED_PROFILE must be default or demo.");
}
// What a fresh database starts with. "default" is the normal behaviour: a
// commercial workspace seeds nothing for itself and gives each new account the
// teaching starter project (server/exampleProject.ts); self-host seeds the demo
// data. "demo" is the public demo workspace: it gets the full demo data (the
// demo accounts and the richer sample renovation, sql/seed.ts) and never the
// starter project, whatever the deployment mode. Set by the control plane for
// the one workspace it runs as the demo.
const seedProfile: SeedProfile = configuredSeedProfile === "demo" ? "demo" : "default";

// Each commercial customer is a tenant — one running instance of this app —
// so the plan tier is instance-wide config, not a per-user DB value. Ignored
// entirely on selfhost, which is always unlimited. This env var is a stand-in
// for the real source of truth: the openstarterkit.dev entitlements server,
// which doesn't exist yet.
const configuredPlanTier = nonEmpty(process.env.PLAN_TIER)?.toLowerCase();
if (configuredPlanTier && !isPlanTier(configuredPlanTier)) {
  throw new Error(`PLAN_TIER must be one of: ${PLAN_TIERS.join(", ")}.`);
}
const planTier: PlanTier = (configuredPlanTier as PlanTier | undefined) ?? "free";

// Where the commercial billing nav item sends people to manage their plan.
// openstarterkit.dev doesn't exist yet, so this is a placeholder destination.
const billingPortalUrl = nonEmpty(process.env.BILLING_PORTAL_URL) ?? "https://openstarterkit.dev/billing";

// Commercial tenants sign in via openstarterkit.dev's BetterAuth instance
// acting as an OAuth provider, JIT-provisioning the local user on first
// login. Each running instance is one tenant, assigned OAUTH_TENANT_ID and
// its own client credentials when provisioned. Every login is additionally
// verified against OAUTH_VERIFY_URL (a callback to the upstream confirming
// the token is genuinely scoped to this tenant) rather than trusting a local
// claim alone. None of this exists on openstarterkit.dev yet — see
// server/auth.ts for the seam.
const oauthIssuerUrl = nonEmpty(process.env.OAUTH_ISSUER_URL) ?? "https://openstarterkit.dev";
const oauth = {
  tenantId: nonEmpty(process.env.OAUTH_TENANT_ID),
  clientId: nonEmpty(process.env.OAUTH_CLIENT_ID),
  clientSecret: nonEmpty(process.env.OAUTH_CLIENT_SECRET),
  issuerUrl: oauthIssuerUrl,
  // The endpoints are spelled out rather than discovered. Better Auth fetches a discovery
  // document once, when the process starts, and if that one request fails it drops the
  // provider for as long as the process lives, which on Workers means every request until
  // the next deploy. Explicit URLs cannot fail that way.
  authorizationUrl: nonEmpty(process.env.OAUTH_AUTHORIZATION_URL) ?? `${oauthIssuerUrl}/api/auth/oauth2/authorize`,
  tokenUrl: nonEmpty(process.env.OAUTH_TOKEN_URL) ?? `${oauthIssuerUrl}/api/auth/oauth2/token`,
  userInfoUrl: nonEmpty(process.env.OAUTH_USERINFO_URL) ?? `${oauthIssuerUrl}/api/auth/oauth2/userinfo`,
  verifyUrl: nonEmpty(process.env.OAUTH_VERIFY_URL) ?? `${oauthIssuerUrl}/api/tenant/verify`,
};
const oauthFieldsPresent = [oauth.tenantId, oauth.clientId, oauth.clientSecret].filter(Boolean).length;
if (deploymentMode === "commercial" && oauthFieldsPresent > 0 && oauthFieldsPresent < 3) {
  throw new Error("OAUTH_TENANT_ID, OAUTH_CLIENT_ID, and OAUTH_CLIENT_SECRET must all be set together.");
}
const oauthConfigured = oauthFieldsPresent === 3;

// Lockout recovery: a single static secret that, when presented, signs in as
// this tenant's existing owner account — it can never create a new user.
// Commercial only; unset disables the escape hatch entirely.
const systemBackupToken = nonEmpty(process.env.SYSTEM_BACKUP_TOKEN);

// The in-app Help panel is served by the control plane in an iframe. Both settings are
// provisioned for commercial tenants; with either missing, or on selfhost, help is off.
// HELP_TENANT_KEY signs the token route and is never sent to a browser or logged.
const help = resolveHelpConfig({
  deploymentMode,
  helpUrl: nonEmpty(process.env.HELP_URL),
  tenantKey: nonEmpty(process.env.HELP_TENANT_KEY),
});
if (deploymentMode === "commercial" && nonEmpty(process.env.HELP_URL) && !help.url) {
  console.warn("HELP_URL must be an https origin (http is allowed only for localhost); the Help panel is off.");
}

const dataDir = nonEmpty(process.env.DATA_DIR) ?? "/data";
const configuredDatabaseUrl = nonEmpty(process.env.DATABASE_URL);
const databaseUrl = configuredDatabaseUrl ?? `file:${path.join(dataDir, "app.db")}`;
const configuredDatabaseProvider = nonEmpty(process.env.DATABASE_PROVIDER)?.toLowerCase();

if (
  configuredDatabaseProvider &&
  configuredDatabaseProvider !== "libsql" &&
  configuredDatabaseProvider !== "postgres" &&
  configuredDatabaseProvider !== "cockroach" &&
  configuredDatabaseProvider !== "d1"
) {
  throw new Error("DATABASE_PROVIDER must be libsql, postgres, cockroach, or d1.");
}

/** Public address of this deployment, for absolute links in email. */
export const appBaseUrl =
  nonEmpty(process.env.BASE_URL) ??
  nonEmpty(process.env.APP_BASE_URL) ??
  `http://localhost:${nonEmpty(process.env.PORT) ?? "5000"}`;

const helpMcp = resolveHelpMcpConfig({
  deploymentMode,
  tenantKey: nonEmpty(process.env.HELP_MCP_TENANT_KEY),
  tenantId: oauth.tenantId,
  baseUrl: appBaseUrl,
  extraAudiences: nonEmpty(process.env.HELP_MCP_AUDIENCES),
});

export const runtimeConfig = {
  deploymentMode,
  seedProfile,
  planTier,
  billingPortalUrl,
  oauth,
  oauthConfigured,
  systemBackupToken,
  help,
  helpMcp,
  seedAdmin: {
    email: nonEmpty(process.env.SEED_ADMIN_EMAIL) ?? "admin@example.com",
    password: nonEmpty(process.env.SEED_ADMIN_PASSWORD),
  },
  dataDir,
  // Free-plan showcases ask RenoVote's main site whether it has its own affiliate
  // link for a product (see server/services/affiliate-links.ts). Set
  // RENOVOTE_AFFILIATE_LOOKUP_URL=off to never ask.
  affiliate: {
    lookupUrl: affiliateLookupUrl(),
    lookupToken: nonEmpty(process.env.RENOVOTE_AFFILIATE_LOOKUP_TOKEN),
    // How long one background request to the main site may take: the main site must
    // answer, even if only with "pending", within this. Cloudflare Workers keep
    // background work alive for about 30 seconds after the response, so 25 seconds
    // leaves room to store the answer. Node deployments that can wait longer may raise it.
    lookupTimeoutMs: Number.parseInt(process.env.RENOVOTE_AFFILIATE_LOOKUP_TIMEOUT_MS ?? "", 10) || 25_000,
  },
  database: {
    provider: configuredDatabaseProvider === "cockroach"
      ? "postgres"
      : (configuredDatabaseProvider as DatabaseProvider | undefined) ?? inferDatabaseProvider(databaseUrl),
    url: databaseUrl,
    authToken: nonEmpty(process.env.DATABASE_AUTH_TOKEN),
    ssl: process.env.DATABASE_SSL === "true" || databaseUrl.includes("sslmode="),
    // Certificates are verified by default; set DATABASE_SSL_REJECT_UNAUTHORIZED=false
    // only for databases with self-signed certs, or supply DATABASE_SSL_CA instead.
    sslRejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
    sslCa: nonEmpty(process.env.DATABASE_SSL_CA),
  },
  assets: {
    provider: (nonEmpty(process.env.ASSET_STORAGE_PROVIDER)?.toLowerCase() ?? "local") as AssetStorageProvider,
    directory: nonEmpty(process.env.ASSET_DIR) ?? path.join(dataDir, "assets"),
    // r2 has no config of its own: it's a Cloudflare R2 bucket binding
    // (env.ASSETS_BUCKET) handed to the Worker at runtime, the same way D1
    // hands over its database binding — see bindR2Bucket in
    // server/storage/r2-asset-storage.ts.
    s3: {
      endpoint: nonEmpty(process.env.S3_ENDPOINT),
      region: nonEmpty(process.env.S3_REGION) ?? "us-east-1",
      bucket: nonEmpty(process.env.S3_BUCKET),
      accessKeyId: nonEmpty(process.env.S3_ACCESS_KEY_ID),
      secretAccessKey: nonEmpty(process.env.S3_SECRET_ACCESS_KEY),
    },
  },
  // Public read-only base URL for a shared bucket holding the demo/sample
  // project's images (sql/demo-assets.ts's SAMPLE_ASSETS) - what
  // sql/seed-assets.ts fetches from when the local disk this repo normally
  // seeds from (data/images) doesn't exist, i.e. every commercial (r2/s3)
  // tenant. A plain public URL rather than an authenticated S3 read: the
  // Worker bundle stubs out @aws-sdk/client-s3 entirely (see
  // scripts/worker-build/build.ts), so anything reachable from inside a
  // Worker has to be a plain fetch(), and this bucket holds nothing but
  // publicly-fine stock/demo imagery to begin with.
  sampleAssetsBaseUrl:
    nonEmpty(process.env.SAMPLE_ASSETS_BASE_URL) ?? "https://pub-d2c50b693f1b473ebbe720bf5a04ac12.r2.dev",
} as const;

// Gates admin tooling that's only for a self-hoster (who owns their own
// instance), never the commercial SaaS — dev build or not.
export const isSelfHost = runtimeConfig.deploymentMode === "selfhost";

if (
  runtimeConfig.assets.provider !== "local" &&
  runtimeConfig.assets.provider !== "s3" &&
  runtimeConfig.assets.provider !== "r2"
) {
  throw new Error("ASSET_STORAGE_PROVIDER must be local, s3, or r2.");
}

const usesPostgresUrl = databaseUrl.startsWith("postgres:") || databaseUrl.startsWith("postgresql:");
if (runtimeConfig.database.provider === "postgres" && !usesPostgresUrl) {
  throw new Error("DATABASE_PROVIDER=postgres requires DATABASE_URL to use postgres:// or postgresql://.");
}
if (runtimeConfig.database.provider === "libsql" && usesPostgresUrl) {
  throw new Error("DATABASE_PROVIDER=libsql cannot use a PostgreSQL DATABASE_URL.");
}
if (runtimeConfig.assets.provider === "s3") {
  const { bucket, accessKeyId, secretAccessKey } = runtimeConfig.assets.s3;
  const missing = [
    !bucket && "S3_BUCKET",
    !accessKeyId && "S3_ACCESS_KEY_ID",
    !secretAccessKey && "S3_SECRET_ACCESS_KEY",
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`ASSET_STORAGE_PROVIDER=s3 requires ${missing.join(", ")}.`);
  }
}

/** True for the public demo workspace (SEED_PROFILE=demo). */
export const isDemoProfile = runtimeConfig.seedProfile === "demo";
