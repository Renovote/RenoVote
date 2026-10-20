import { and, count, countDistinct, eq, sum } from "drizzle-orm";
import { db } from "./db";
import { assetMetadata, featuredItems, ideas, projectMembers, projects, tasks } from "@database/schema";
import { isDemoProfile, runtimeConfig } from "./config/runtime";
import { ENTITLEMENT_LIMITS, UNLIMITED_ENTITLEMENTS, type EntitlementLimits } from "../contracts/entitlements";

/**
 * Serializes every "read current usage, then write" quota check onto a single
 * queue within this process. A commercial tenant is one running instance, so
 * for the normal single-process deployment (the Bun server this repo ships)
 * this closes the TOCTOU race completely: two concurrent requests that would
 * otherwise both read "9 of 10" and both write can no longer interleave.
 *
 * This does NOT serialize across multiple processes/isolates sharing one
 * database (e.g. a multi-isolate Cloudflare Workers deployment on D1) — the
 * lock is process-local, not a DB-level lock. The database layer here spans
 * three engines (libsql, Postgres, D1) with no portable cross-engine locking
 * primitive (advisory locks and SELECT ... FOR UPDATE are Postgres-only), so
 * closing that remaining multi-process gap is left as follow-up rather than
 * solved here.
 */
let entitlementLockTail: Promise<unknown> = Promise.resolve();

export function withEntitlementLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = entitlementLockTail.then(fn, fn);
  entitlementLockTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/**
 * Resolves this tenant's entitlement limits. A commercial "tenant" is one
 * running instance of the app, so this is instance-wide config — not a
 * per-user lookup. Selfhost instances are always unlimited.
 *
 * Stub: reads `runtimeConfig.planTier` (the PLAN_TIER env var). Once
 * openstarterkit.dev exists, this is the seam to replace with a live call to
 * that service instead.
 */
const GB = 1024 ** 3;

/**
 * The public demo. Every feature is on, and the counts that normally cap a
 * workspace are lifted, because they are workspace-wide and the demo holds one
 * copy of the sample renovation for every visitor at once: a plan that allows
 * 50 projects would refuse everyone's own the moment 50 people had arrived.
 * What visitors can add is still bounded, by a finite bucket and a ceiling on
 * items per project, and the number of copies is capped separately (see
 * server/config/demo-sandbox-policy.ts).
 */
export const DEMO_ENTITLEMENTS: EntitlementLimits = {
  ...UNLIMITED_ENTITLEMENTS,
  storageBytes: 5 * GB,
  maxItemsPerProject: 500,
  // A public demo hands strangers a private copy; they get no API tokens.
  mcpAccess: false,
};

export function getEntitlements(): EntitlementLimits {
  if (isDemoProfile) {
    return DEMO_ENTITLEMENTS;
  }
  if (runtimeConfig.deploymentMode === "selfhost") {
    return UNLIMITED_ENTITLEMENTS;
  }
  return ENTITLEMENT_LIMITS[runtimeConfig.planTier];
}

// Archived projects don't count as "active" and can't be published, so both
// counts below exclude them — that's the whole point of archiving: it's the
// customer-facing lever for a downgrade to stop counting against the new,
// lower limits without deleting anything. See server/services/archive.ts.
export async function countActiveProjects(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(projects).where(and(eq(projects.isArchived, false), eq(projects.isExample, false)));
  return row?.value ?? 0;
}

export async function countPublicShowcases(): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projects)
    .where(and(eq(projects.isPublic, true), eq(projects.isArchived, false), eq(projects.isExample, false)));
  return row?.value ?? 0;
}

/** Distinct people added as project members, tenant-wide — the "seats" used. */
export async function countCollaborators(): Promise<number> {
  const [row] = await db.select({ value: countDistinct(projectMembers.userId) }).from(projectMembers);
  return row?.value ?? 0;
}

export async function getStorageUsedBytes(): Promise<number> {
  const [row] = await db.select({ value: sum(assetMetadata.size) }).from(assetMetadata);
  return Number(row?.value ?? 0);
}

/**
 * "Items" for the per-project cap: everything a user adds to a project that
 * the plan is meant to bound — ideas, tasks, and the featured (shoppable)
 * items hung off an idea. Featured items have no projectId of their own, so
 * they're counted via a join through their idea.
 */
export async function countItemsForProject(projectId: string): Promise<number> {
  const [[ideaRow], [taskRow], [itemRow]] = await Promise.all([
    db.select({ value: count() }).from(ideas).where(and(eq(ideas.projectId, projectId), eq(ideas.kind, "idea"), eq(ideas.isArchived, false))),
    db.select({ value: count() }).from(tasks).where(and(eq(tasks.projectId, projectId), eq(tasks.isArchived, false))),
    db
      .select({ value: count() })
      .from(featuredItems)
      .innerJoin(ideas, eq(featuredItems.ideaId, ideas.id))
      .where(and(eq(ideas.projectId, projectId), eq(ideas.kind, "idea"), eq(ideas.isArchived, false))),
  ]);
  return (ideaRow?.value ?? 0) + (taskRow?.value ?? 0) + (itemRow?.value ?? 0);
}

export interface EntitlementCheck {
  allowed: boolean;
  limit: number;
  current: number;
}

async function check(current: () => Promise<number>, limit: number): Promise<EntitlementCheck> {
  if (!Number.isFinite(limit)) {
    return { allowed: true, limit, current: 0 };
  }
  const value = await current();
  return { allowed: value < limit, limit, current: value };
}

export const entitlementMessages = {
  maxActiveProjects: (limit: number) =>
    `This plan allows up to ${limit} active project${limit === 1 ? "" : "s"}. Upgrade to add more.`,
  maxPublicShowcases: (limit: number) =>
    `This plan allows up to ${limit} public showcase${limit === 1 ? "" : "s"}. Upgrade to publish more.`,
  maxCollaborators: (limit: number) =>
    `This plan allows up to ${limit} collaborator${limit === 1 ? "" : "s"} across all projects. Upgrade to invite more.`,
  maxItemsPerProject: (limit: number) =>
    `This plan allows up to ${limit} item${limit === 1 ? "" : "s"} per project. Upgrade to add more.`,
  storageBytes: (limit: number) =>
    `This plan includes ${(limit / (1024 * 1024)).toFixed(0)} MB of storage. Upgrade for more room.`,
};

export async function checkActiveProjectLimit(): Promise<EntitlementCheck> {
  return check(countActiveProjects, getEntitlements().maxActiveProjects);
}

export async function checkPublicShowcaseLimit(): Promise<EntitlementCheck> {
  return check(countPublicShowcases, getEntitlements().maxPublicShowcases);
}

export async function checkCollaboratorLimit(): Promise<EntitlementCheck> {
  return check(countCollaborators, getEntitlements().maxCollaborators);
}

export async function checkItemsPerProjectLimit(projectId: string): Promise<EntitlementCheck> {
  return check(() => countItemsForProject(projectId), getEntitlements().maxItemsPerProject);
}

export async function checkStorageLimit(incomingBytes: number): Promise<EntitlementCheck> {
  const limit = getEntitlements().storageBytes;
  if (!Number.isFinite(limit)) {
    return { allowed: true, limit, current: 0 };
  }
  const used = await getStorageUsedBytes();
  return { allowed: used + incomingBytes <= limit, limit, current: used };
}

/**
 * Thrown by storeUploadedAsset when the tenant's storage entitlement would be
 * exceeded. `status` lets it fall through an uncaught route straight to the
 * app's default Express error handler as a 403 rather than a 500.
 */
export class EntitlementLimitError extends Error {
  readonly status = 403;
}

export async function assertWithinStorageLimit(incomingBytes: number): Promise<void> {
  const result = await checkStorageLimit(incomingBytes);
  if (!result.allowed) {
    throw new EntitlementLimitError(entitlementMessages.storageBytes(result.limit));
  }
}

export interface EntitlementUsageMeter {
  current: number;
  limit: number | null;
}

export interface EntitlementUsageSnapshot {
  unlimited: boolean;
  planTier: string;
  activeProjects: EntitlementUsageMeter;
  publicShowcases: EntitlementUsageMeter;
  collaborators: EntitlementUsageMeter;
  storageBytes: EntitlementUsageMeter;
  originalImageRetention: boolean;
  renovoteBranding: boolean;
}

/** Instance-wide usage vs. limits, for the "what am I allowed" surface. */
export async function getEntitlementUsage(): Promise<EntitlementUsageSnapshot> {
  const entitlements = getEntitlements();
  const unlimited = runtimeConfig.deploymentMode === "selfhost";
  const toLimit = (value: number) => (Number.isFinite(value) ? value : null);

  const [activeProjects, publicShowcases, collaborators, storageUsed] = await Promise.all([
    countActiveProjects(),
    countPublicShowcases(),
    countCollaborators(),
    getStorageUsedBytes(),
  ]);

  return {
    unlimited,
    planTier: runtimeConfig.planTier,
    activeProjects: { current: activeProjects, limit: toLimit(entitlements.maxActiveProjects) },
    publicShowcases: { current: publicShowcases, limit: toLimit(entitlements.maxPublicShowcases) },
    collaborators: { current: collaborators, limit: toLimit(entitlements.maxCollaborators) },
    storageBytes: { current: storageUsed, limit: toLimit(entitlements.storageBytes) },
    originalImageRetention: entitlements.originalImageRetention,
    renovoteBranding: entitlements.renovoteBranding,
  };
}
