import { and, inArray, isNull, sql } from "drizzle-orm";
import {
  addresses,
  assetMetadata,
  decisionEvents,
  draftSnapshots,
  featuredItems,
  floorplanAssets,
  ideas,
  projects,
  promotions,
  publishedVersions,
  taskPhotos,
  tasks,
  users,
  vendors,
} from "@database/schema";
import { db } from "../db";
import { assetStorage } from "../storage/index";
import { purgeAssetKeys } from "./assets";

/**
 * Daily cleanup of uploads nothing owns any more.
 *
 * Deleting records already deletes their files (see removeManagedAssets,
 * purgeAssetKeys and cleanupUnusedMedia), so this is the safety net for what those
 * could not catch: files from before that existed, a request that died between
 * storing a file and recording it, and deletions that failed and were left behind.
 *
 * It only ever deletes a file that is old enough, looks like one of our own uploads,
 * and is not referenced by anything in the database.
 */

/** Anything younger is left alone, so an upload that is still being attached is never lost. */
export const SWEEP_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_LISTED = 20_000;
const MAX_DELETED = 500;
const PAGE_SIZE = 1000;
const LOOKUP_CHUNK = 90; // D1 allows 100 bound variables per statement.

/** The folders storeUploadedAsset is called with. Keys elsewhere in the bucket (the client bundle, shared samples) are never swept. */
export const UPLOAD_FOLDERS = ["ideas", "tasks/photos", "tasks/featured", "project-media", "vendors/logo", "floorplans", "showcase-videos"] as const;
const UPLOAD_KEY = new RegExp(`^(${UPLOAD_FOLDERS.map((folder) => folder.replace("/", "\\/")).join("|")})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-`, "i");
export const isUploadKey = (key: string) => UPLOAD_KEY.test(key);

/**
 * Every place a stored file can be pointed at. A file found here is in use. When a column
 * that holds URLs or JSON snapshots is added, add it here: the schema test fails until you do.
 */
export const REFERENCE_COLUMNS: Array<[table: string, column: unknown]> = [
  ["users", users.profileImageUrl],
  ["addresses", addresses.floorplanUrl],
  ["projects", projects.featuredImageUrl],
  ["projects", projects.startingImageUrl],
  ["projects", projects.floorplanUrl],
  ["projects", projects.showcaseCopy],
  ["vendors", vendors.logoUrl],
  ["tasks", tasks.featuredPhotoUrl],
  ["taskPhotos", taskPhotos.photoUrl],
  ["ideas", ideas.imageUrls],
  ["featuredItems", featuredItems.imageUrl],
  ["featuredItems", featuredItems.receiptUrl],
  ["floorplanAssets", floorplanAssets.url],
  ["publishedVersions", publishedVersions.phases],
  ["publishedVersions", publishedVersions.tasks],
  ["publishedVersions", publishedVersions.ideas],
  ["publishedVersions", publishedVersions.projectSnapshot],
  ["publishedVersions", publishedVersions.taskPhotos],
  ["publishedVersions", publishedVersions.featuredItems],
  ["publishedVersions", publishedVersions.floorplanRooms],
  ["draftSnapshots", draftSnapshots.snapshot],
  ["promotions", promotions.snapshot],
  ["decisionEvents", decisionEvents.payload],
];

const TABLES: Record<string, any> = { users, addresses, projects, vendors, tasks, taskPhotos, ideas, featuredItems, floorplanAssets, publishedVersions, draftSnapshots, promotions, decisionEvents };

/** True when any record still points at this storage key. */
export async function isReferenced(key: string): Promise<boolean> {
  // Text search on purpose: URLs hide inside JSON snapshots and arrays. Keys only contain
  // letters, digits, dots, dashes and slashes, so nothing needs escaping for LIKE.
  const pattern = `%${key}%`;
  for (const [table, column] of REFERENCE_COLUMNS) {
    const [hit] = await db
      .select({ one: sql`1` })
      .from(TABLES[table])
      .where(sql`CAST(${column} AS TEXT) LIKE ${pattern}`)
      .limit(1);
    if (hit) return true;
  }
  return false;
}

const asTime = (value: unknown) => (value instanceof Date ? value.getTime() : new Date(String(value).includes("T") || String(value).includes("Z") ? String(value) : `${String(value).replace(" ", "T")}Z`).getTime());

export interface SweepResult {
  /** Metadata rows whose owner is gone and that nothing uses. */
  ownerless: number;
  /** Files in storage with no record at all and no use. */
  unrecorded: number;
  failed: number;
  truncated: boolean;
}

export async function sweepOrphanedAssets(options: { now?: Date } = {}): Promise<SweepResult> {
  const cutoff = (options.now ?? new Date()).getTime() - SWEEP_MIN_AGE_MS;
  const result: SweepResult = { ownerless: 0, unrecorded: 0, failed: 0, truncated: false };
  let budget = MAX_DELETED;

  // 1. Recorded files whose address and project are both gone (the foreign keys null them).
  const ownerless = await db
    .select({ key: assetMetadata.storageKey, createdAt: assetMetadata.createdAt })
    .from(assetMetadata)
    .where(and(isNull(assetMetadata.addressId), isNull(assetMetadata.projectId)))
    .limit(MAX_DELETED);
  for (const row of ownerless) {
    if (budget <= 0) break;
    if (!isUploadKey(row.key) || asTime(row.createdAt) > cutoff) continue;
    if (await isReferenced(row.key)) continue;
    const outcome = await purgeAssetKeys([row.key]);
    result.ownerless += outcome.deleted;
    result.failed += outcome.failed;
    budget -= 1;
  }

  // 2. Files in storage that were never recorded, or whose record is already gone.
  let listed = 0;
  for (const folder of UPLOAD_FOLDERS) {
    let cursor: string | undefined;
    do {
      const page = await assetStorage.list({ prefix: `${folder}/`, cursor, limit: PAGE_SIZE });
      cursor = page.cursor;
      listed += page.objects.length;
      const old = page.objects.filter((object) => isUploadKey(object.key) && object.uploadedAt.getTime() <= cutoff);
      for (let index = 0; index < old.length; index += LOOKUP_CHUNK) {
        const chunk = old.slice(index, index + LOOKUP_CHUNK);
        const recorded = new Set((await db.select({ key: assetMetadata.storageKey }).from(assetMetadata).where(inArray(assetMetadata.storageKey, chunk.map((object) => object.key)))).map((row) => row.key));
        for (const object of chunk) {
          if (budget <= 0 || recorded.has(object.key)) continue;
          if (await isReferenced(object.key)) continue;
          try {
            await assetStorage.delete(object.key);
            result.unrecorded += 1;
          } catch (error) {
            result.failed += 1;
            console.error(`Could not delete orphaned asset ${object.key}:`, error);
          }
          budget -= 1;
        }
      }
      if (listed >= MAX_LISTED || budget <= 0) {
        if (cursor || budget <= 0) result.truncated = true;
        cursor = undefined;
      }
    } while (cursor);
    if (listed >= MAX_LISTED || budget <= 0) break;
  }
  if (result.ownerless || result.unrecorded || result.failed || result.truncated) {
    console.log(`Asset sweep: removed ${result.ownerless} ownerless and ${result.unrecorded} unrecorded files, ${result.failed} failed${result.truncated ? ", stopped early (will continue next run)" : ""}.`);
  }
  return result;
}

let lastRunDay = "";

/**
 * Runs the sweep once a day, in the 03:00-03:04 UTC window, so it can be called from every
 * scheduler tick. Running twice is harmless; this only keeps it from doing so needlessly.
 * ASSET_SWEEP=off turns it off, for a bucket that something else also writes into.
 */
export async function sweepOrphanedAssetsIfDue(now: Date = new Date()): Promise<SweepResult | null> {
  if (process.env.ASSET_SWEEP === "off") return null;
  if (now.getUTCHours() !== 3 || now.getUTCMinutes() >= 5) return null;
  const day = now.toISOString().slice(0, 10);
  if (lastRunDay === day) return null;
  lastRunDay = day;
  return sweepOrphanedAssets({ now });
}
