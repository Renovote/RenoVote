import path from "node:path";
import { PLAN_TIERS, isPlanTier, type PlanTier } from "../../contracts/entitlements";

export type DatabaseProvider = "libsql" | "postgres";
export type AssetStorageProvider = "local" | "s3";
export type DeploymentMode = "commercial" | "selfhost";

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function inferDatabaseProvider(url: string): DatabaseProvider {
  return url.startsWith("postgres:") || url.startsWith("postgresql:")
    ? "postgres"
    : "libsql";
}

const configuredDeploymentMode = nonEmpty(process.env.DEPLOYMENT_MODE)?.toLowerCase();
if (configuredDeploymentMode && configuredDeploymentMode !== "commercial" && configuredDeploymentMode !== "selfhost") {
  throw new Error("DEPLOYMENT_MODE must be commercial or selfhost.");
}
// Commercial (our hosted SaaS) is the default run type; self-hosters opt in explicitly.
const deploymentMode: DeploymentMode = configuredDeploymentMode === "selfhost" ? "selfhost" : "commercial";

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

const dataDir = nonEmpty(process.env.DATA_DIR) ?? "/data";
const configuredDatabaseUrl = nonEmpty(process.env.DATABASE_URL);
const databaseUrl = configuredDatabaseUrl ?? `file:${path.join(dataDir, "app.db")}`;
const configuredDatabaseProvider = nonEmpty(process.env.DATABASE_PROVIDER)?.toLowerCase();

if (configuredDatabaseProvider && configuredDatabaseProvider !== "libsql" && configuredDatabaseProvider !== "postgres" && configuredDatabaseProvider !== "cockroach") {
  throw new Error("DATABASE_PROVIDER must be libsql, postgres, or cockroach.");
}

export const runtimeConfig = {
  deploymentMode,
  planTier,
  billingPortalUrl,
  dataDir,
  database: {
    provider: configuredDatabaseProvider === "cockroach"
      ? "postgres"
      : (configuredDatabaseProvider as DatabaseProvider | undefined) ?? inferDatabaseProvider(databaseUrl),
    url: databaseUrl,
    authToken: nonEmpty(process.env.DATABASE_AUTH_TOKEN),
    ssl: process.env.DATABASE_SSL === "true" || databaseUrl.includes("sslmode="),
  },
  assets: {
    provider: (nonEmpty(process.env.ASSET_STORAGE_PROVIDER)?.toLowerCase() ?? "local") as AssetStorageProvider,
    directory: nonEmpty(process.env.ASSET_DIR) ?? path.join(dataDir, "assets"),
    s3: {
      endpoint: nonEmpty(process.env.S3_ENDPOINT),
      region: nonEmpty(process.env.S3_REGION) ?? "us-east-1",
      bucket: nonEmpty(process.env.S3_BUCKET),
      accessKeyId: nonEmpty(process.env.S3_ACCESS_KEY_ID),
      secretAccessKey: nonEmpty(process.env.S3_SECRET_ACCESS_KEY),
    },
  },
} as const;

// Gates admin tooling that's only for a self-hoster (who owns their own
// instance), never the commercial SaaS — dev build or not.
export const isSelfHost = runtimeConfig.deploymentMode === "selfhost";

if (runtimeConfig.assets.provider !== "local" && runtimeConfig.assets.provider !== "s3") {
  throw new Error("ASSET_STORAGE_PROVIDER must be local or s3.");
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
