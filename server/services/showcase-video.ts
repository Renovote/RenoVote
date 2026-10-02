import { and, eq } from "drizzle-orm";
import { assetMetadata } from "@database/schema";
import { db } from "../db";
import type { ShowcaseCopy } from "../../contracts/showcase";
import { MAX_VIDEO_UPLOAD_BYTES } from "../config/runtime";
import { removeManagedAssets, storeUploadedAsset, type UploadedFileLike, type AssetOwnership } from "./assets";
import { storage } from "../storage";
import { withEntitlementLock } from "../entitlements";

export async function cleanupShowcaseVideos(projectId: string, urls: string[]) {
  return withEntitlementLock(async () => {
  const project = await storage.getProject(projectId);
  const versions = await storage.getPublishedVersions(projectId);
  const referenced = new Set([project, ...versions.map(version => version.projectSnapshot as typeof project)].flatMap(record => Object.values(record?.showcaseCopy?.videos ?? {}).flatMap(video => video ? [video.url] : [])));
  const tasks = await storage.getTasksByProjectId(projectId);
  const ideas = await storage.getIdeasByProjectId(projectId);
  const photos = (await Promise.all(tasks.map(task => storage.getTaskPhotos(task.id)))).flat();
  const collect = (record: any) => {
    for (const url of [record?.featuredPhotoUrl, record?.featuredImageUrl, record?.startingImageUrl, record?.photoUrl, ...(record?.imageUrls ?? [])]) if (typeof url === "string") referenced.add(url);
  };
  [project, ...tasks, ...ideas, ...photos].forEach(collect);
  for (const version of versions) {
    collect(version.projectSnapshot);
    for (const list of [version.tasks, version.ideas, version.taskPhotos]) if (Array.isArray(list)) list.forEach(collect);
  }
  for (const url of new Set(urls)) {
    if (referenced.has(url)) continue;
    const [owned] = await db.select().from(assetMetadata).where(and(eq(assetMetadata.storageKey, url.slice(8)), eq(assetMetadata.projectId, projectId), eq(assetMetadata.assetType, "showcase-videos")));
    if (!owned) continue;
    await removeManagedAssets([url]);
  }
  });
}

export async function removeProjectVideos(projectId: string) {
  const assets = await db.select().from(assetMetadata).where(and(eq(assetMetadata.projectId, projectId), eq(assetMetadata.assetType, "showcase-videos")));
  return removeManagedAssets(assets.map(asset => `/assets/${asset.storageKey}`));
}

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
