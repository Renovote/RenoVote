import crypto from "node:crypto";
import { assetMetadata } from "@database/schema";
import { db } from "../db";
import { assetStorage } from "../storage/index";
import { eq, inArray, or } from "drizzle-orm";
import { assertWithinStorageLimit, getEntitlements, withEntitlementLock } from "../entitlements";

function sanitizeFilename(filename: string): string {
  return filename.toLowerCase().replace(/[^a-z0-9.\-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "asset";
}

export interface AssetOwnership {
  addressId?: string | null;
  projectId?: string | null;
  uploadedBy?: string | null;
}

// Structural, not Express.Multer.File: both multer (Node/Express) and the
// Hono multipart adapter (server/http/lib/multipart.ts) produce objects
// shaped like this, so this function works unchanged on both HTTP layers.
export interface UploadedFileLike {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export async function storeUploadedAsset(
  folder: string,
  file: UploadedFileLike,
  ownership: AssetOwnership = {},
): Promise<{ key: string; url: string }> {
  // The storage entitlement is tenant-wide (sum of assetMetadata.size), so
  // "check used bytes, then write" has to be one atomic unit — otherwise two
  // concurrent uploads can each see room and jointly exceed the cap. This is
  // the single funnel point for every upload path in the app, so locking
  // here closes the race everywhere at once (see withEntitlementLock's docs
  // for what it does and doesn't cover).
  return withEntitlementLock(async () => {
    await assertWithinStorageLimit(file.size);
    const key = `${folder}/${crypto.randomUUID()}-${sanitizeFilename(file.originalname)}`;
    await assetStorage.put({ key, body: file.buffer, contentType: file.mimetype });
    try {
      await db.insert(assetMetadata).values({
        ...ownership,
        originalFilename: file.originalname,
        storageKey: key,
        mimeType: file.mimetype || null,
        size: file.size,
        assetType: folder,
      });
    } catch (error) {
      await assetStorage.delete(key).catch(() => undefined);
      throw error;
    }
    return { key, url: `/assets/${key}` };
  });
}

export async function readAsset(key: string, range?: string) {
  return assetStorage.read(key, range);
}

function keyFromUrl(url: string): string | null {
  return url.startsWith("/assets/") ? url.slice("/assets/".length) : null;
}

async function bodyToBuffer(body: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Delete managed objects and their metadata before an owning record is deleted.
 * The returned compensator restores both layers if that record operation fails.
 *
 * Pass `replacing: true` when this is replacing an image (not deleting its
 * owning record) — on a tier with original-image retention, the old object
 * is then left in place instead of deleted. Record-deletion call sites should
 * leave this off, since there's no reason to retain an orphaned image forever.
 */
export async function removeManagedAssets(
  urls: Array<string | null | undefined>,
  options: { replacing?: boolean } = {},
): Promise<() => Promise<void>> {
  if (options.replacing && getEntitlements().originalImageRetention) {
    return async () => undefined;
  }
  const keys = urls.flatMap((url) => typeof url === "string" ? [keyFromUrl(url)] : []).filter((key): key is string => Boolean(key));
  if (!keys.length) return async () => undefined;

  const metadata = await db.select().from(assetMetadata).where(inArray(assetMetadata.storageKey, keys));
  if (!metadata.length) return async () => undefined;
  const snapshots = await Promise.all(metadata.map(async (record) => {
    const object = await assetStorage.read(record.storageKey);
    return { record, body: object ? await bodyToBuffer(object.body) : null };
  }));

  const deleted = [] as typeof snapshots;
  try {
    for (const snapshot of snapshots) {
      await assetStorage.delete(snapshot.record.storageKey);
      deleted.push(snapshot);
    }
  } catch (error) {
    await Promise.all(deleted.map(async ({ record, body }) => {
      if (body) await assetStorage.put({ key: record.storageKey, body, contentType: record.mimeType ?? undefined });
    }));
    throw error;
  }

  try {
    await db.delete(assetMetadata).where(inArray(assetMetadata.storageKey, metadata.map((record) => record.storageKey)));
  } catch (error) {
    await Promise.all(snapshots.map(async ({ record, body }) => {
      if (body) await assetStorage.put({ key: record.storageKey, body, contentType: record.mimeType ?? undefined });
    }));
    throw error;
  }

  return async () => {
    for (const { record, body } of snapshots) {
      if (body) await assetStorage.put({ key: record.storageKey, body, contentType: record.mimeType ?? undefined });
    }
    if (metadata.length) await db.insert(assetMetadata).values(metadata);
  };
}

/**
 * Storage keys of everything uploaded for an address or its projects. Collect these
 * BEFORE deleting the owning record: the foreign keys only null the ownership columns,
 * so afterwards nothing says whose the files were.
 */
export async function collectOwnedAssetKeys(scope: { addressId?: string; projectIds?: string[] }): Promise<string[]> {
  const conditions = [
    ...(scope.addressId ? [eq(assetMetadata.addressId, scope.addressId)] : []),
    ...(scope.projectIds?.length ? [inArray(assetMetadata.projectId, scope.projectIds)] : []),
  ];
  if (!conditions.length) return [];
  const rows = await db.select({ key: assetMetadata.storageKey }).from(assetMetadata).where(or(...conditions));
  return rows.map((row) => row.key);
}

/**
 * Deletes objects and their metadata once the record that owned them is gone.
 * Best effort and ordered so a failure stays visible: an object that cannot be
 * deleted keeps its metadata row, so it still counts against the storage limit
 * and can be retried, instead of becoming an invisible orphan. Never throws.
 */
export async function purgeAssetKeys(keys: string[]): Promise<{ deleted: number; failed: number }> {
  let deleted = 0;
  let failed = 0;
  for (let index = 0; index < keys.length; index += 25) {
    const batch = keys.slice(index, index + 25);
    const removed: string[] = [];
    await Promise.all(batch.map(async (key) => {
      try {
        await assetStorage.delete(key);
        removed.push(key);
      } catch (error) {
        failed += 1;
        console.error(`Could not delete asset ${key}:`, error);
      }
    }));
    if (!removed.length) continue;
    try {
      await db.delete(assetMetadata).where(inArray(assetMetadata.storageKey, removed));
      deleted += removed.length;
    } catch (error) {
      failed += removed.length;
      console.error("Could not delete asset metadata:", error);
    }
  }
  return { deleted, failed };
}
