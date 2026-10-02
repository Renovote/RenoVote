import { normalizeMediaUrl, isVideoUrl } from "../../contracts/media";
import { EntitlementLimitError, getEntitlements } from "../entitlements";
import { storeUploadedAsset, type UploadedFileLike, type AssetOwnership } from "./assets";
import { uploadShowcaseVideo, validateVideoAssets } from "./showcase-video";

export async function validateMediaUrl(value: string, projectId: string, current: string[] = []): Promise<string> {
  if (current.includes(value)) return value;
  const url = normalizeMediaUrl(value);
  if (isVideoUrl(url)) {
    if (!getEntitlements().showcaseVideo) throw new EntitlementLimitError("Videos are included with Plus and higher plans.");
    if (url.startsWith("/assets/")) await validateVideoAssets({ videos: { "section:hero": { url, autoplay: false, muted: true, loop: false, controls: true } } }, projectId);
  }
  return url;
}

export async function storeMediaAsset(folder: string, file: UploadedFileLike, ownership: AssetOwnership) {
  if (file.mimetype.startsWith("video/") || /\.(mp4|webm)$/i.test(file.originalname)) {
    if (!getEntitlements().showcaseVideo) throw new EntitlementLimitError("Videos are included with Plus and higher plans.");
    return uploadShowcaseVideo(file, ownership);
  }
  if (!file.mimetype.startsWith("image/")) throw new Error("Choose an image, MP4 or WebM video.");
  return storeUploadedAsset(folder, file, ownership);
}
