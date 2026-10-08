import { queryClient } from "@/lib/queryClient";
import type { User } from "@contracts/models";

// Photos are converted to WebP in the browser before they are uploaded, so the
// server (which on Cloudflare Workers has no image library) only ever stores
// the small version. Whether that happens is the person's own profile setting;
// the server resolves it against the plan default, so `user.imageCompression`
// is already a concrete on/off by the time it reaches us.

/** Longest edge kept; larger photos are scaled down to this. */
export const MAX_IMAGE_EDGE = 2560;
export const WEBP_QUALITY = 0.82;

// Only formats where WebP is a clear win. GIFs may be animated, SVGs are
// vectors, and WebP is already what we would produce.
const COMPRESSIBLE_TYPES = new Set(["image/jpeg", "image/png"]);

export function isImageCompressionEnabled(): boolean {
  const user = queryClient.getQueryData<User | null>(["/api/auth/user"]);
  return Boolean((user as { imageCompression?: boolean } | null | undefined)?.imageCompression);
}

export function scaledSize(width: number, height: number, maxEdge = MAX_IMAGE_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function webpName(name: string): string {
  return `${name.replace(/\.[^./\\]+$/, "") || "image"}.webp`;
}

async function encodeWebp(file: File): Promise<Blob | null> {
  // from-image applies the EXIF rotation, which the re-encode would otherwise drop.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = scaledSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", WEBP_QUALITY));
  } finally {
    bitmap.close();
  }
}

/**
 * The WebP version of `file`, or `file` itself when it is not a JPEG/PNG, the
 * browser cannot encode WebP (some fall back to PNG), the conversion fails, or
 * the result would not actually be smaller. Never throws: a failed conversion
 * must not block an upload.
 */
export async function compressImageFile(file: File): Promise<File> {
  if (!COMPRESSIBLE_TYPES.has(file.type)) return file;
  try {
    const blob = await encodeWebp(file);
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
    return new File([blob], webpName(file.name), { type: "image/webp", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** Use at each upload: converts when the signed-in person has compression on. */
export async function prepareImageForUpload(file: File): Promise<File> {
  return isImageCompressionEnabled() ? compressImageFile(file) : file;
}

export function prepareImagesForUpload(files: File[]): Promise<File[]> {
  return Promise.all(files.map(prepareImageForUpload));
}
