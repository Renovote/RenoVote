import { and, eq } from "drizzle-orm";
import { assetMetadata, decisionEvents, decisions } from "@database/schema";
import { db } from "../db";
import type { ShowcaseCopy } from "../../contracts/showcase";
import { MAX_VIDEO_UPLOAD_BYTES } from "../config/runtime";
import { removeManagedAssets, storeUploadedAsset, type UploadedFileLike, type AssetOwnership } from "./assets";
import { storage } from "../storage";
import { withEntitlementLock } from "../entitlements";

/**
 * Deletes media a project no longer uses. Callers pass the URLs a change just
 * replaced or removed; each is deleted only if it is the project's own upload and
 * nothing still points at it: not the live records, not a published version, and
 * not a decision's saved snapshot of an idea. Covers images and videos alike.
 */
export async function cleanupUnusedMedia(projectId: string, urls: string[]) {
  return withEntitlementLock(async () => {
  const candidates = [...new Set(urls)].filter(url => url.startsWith("/assets/"));
  if (!candidates.length) return;
  const project = await storage.getProject(projectId);
  const versions = await storage.getPublishedVersions(projectId);
  const tasks = await storage.getTasksByProjectId(projectId);
  const ideas = await storage.getIdeasByProjectId(projectId);
  const photos = (await Promise.all(tasks.map(task => storage.getTaskPhotos(task.id)))).flat();
  const products = await storage.getFeaturedItemsByProjectId(projectId);
  const decisionRecords = await db
    .select({ payload: decisionEvents.payload })
    .from(decisionEvents)
    .innerJoin(decisions, eq(decisions.id, decisionEvents.decisionId))
    .where(eq(decisions.projectId, projectId));
  // A plain text search is deliberate: references hide in JSON snapshots and showcase copy,
  // and a missed one would delete an image that something still shows.
  const haystack = JSON.stringify([project, versions, tasks, ideas, photos, products, decisionRecords]);
  for (const url of candidates) {
    if (haystack.includes(url)) continue;
    const [owned] = await db.select().from(assetMetadata).where(and(eq(assetMetadata.storageKey, url.slice("/assets/".length)), eq(assetMetadata.projectId, projectId)));
    if (!owned) continue;
    await removeManagedAssets([url]);
  }
  });
}

/** The old name, kept so existing call sites keep working; it now covers images too. */
export const cleanupShowcaseVideos = cleanupUnusedMedia;

export async function validateVideoAssets(copy: ShowcaseCopy, projectId: string) {
  for (const video of Object.values(copy.videos ?? {})) {
    if (!video?.url.startsWith("/assets/")) continue;
    const [asset] = await db.select().from(assetMetadata).where(and(eq(assetMetadata.storageKey, video.url.slice(8)), eq(assetMetadata.projectId, projectId), eq(assetMetadata.assetType, "showcase-videos")));
    if (!asset) throw new Error("Video does not belong to this project.");
  }
}

export async function uploadShowcaseVideo(file: UploadedFileLike, ownership: AssetOwnership) {
  if (!file.size || file.size > MAX_VIDEO_UPLOAD_BYTES) throw new Error("Choose a video under 100 MB.");
  const mp4 = file.mimetype === "video/mp4" && file.buffer.subarray(4, 8).toString() === "ftyp";
  const webm = file.mimetype === "video/webm" && file.buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (!mp4 && !webm) throw new Error("Upload an MP4 or WebM video.");
  return storeUploadedAsset("showcase-videos", { ...file, originalname: `video.${mp4 ? "mp4" : "webm"}` }, ownership);
}
