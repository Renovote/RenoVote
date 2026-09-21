import { count, countDistinct, eq, sum } from "drizzle-orm";
import { db } from "./db";
import { assetMetadata, projectMembers, projects } from "@database/schema";
import { runtimeConfig } from "./config/runtime";
import { ENTITLEMENT_LIMITS, UNLIMITED_ENTITLEMENTS, type EntitlementLimits } from "../contracts/entitlements";

/**
 * Resolves this tenant's entitlement limits. A commercial "tenant" is one
 * running instance of the app, so this is instance-wide config — not a
 * per-user lookup. Selfhost instances are always unlimited.
 *
 * Stub: reads `runtimeConfig.planTier` (the PLAN_TIER env var). Once
 * openstarterkit.dev exists, this is the seam to replace with a live call to
 * that service instead.
 */
export function getEntitlements(): EntitlementLimits {
  if (runtimeConfig.deploymentMode === "selfhost") {
    return UNLIMITED_ENTITLEMENTS;
  }
  return ENTITLEMENT_LIMITS[runtimeConfig.planTier];
}

export async function countActiveProjects(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(projects);
  return row?.value ?? 0;
}

export async function countPublicShowcases(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(projects).where(eq(projects.isPublic, true));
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

export async function checkItemsPerProjectLimit(currentCount: number): Promise<EntitlementCheck> {
  return check(async () => currentCount, getEntitlements().maxItemsPerProject);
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
