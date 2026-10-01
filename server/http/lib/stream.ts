import { Readable } from "node:stream";
import type { StoredAsset } from "../../storage/asset-storage";

/**
 * Turns a StoredAsset (Node Readable body, from any AssetStorageAdapter —
 * local disk, S3, or R2) into a Fetch Response, replacing the Express route's
 * manual object.body.pipe(res). Readable.toWeb works the same way on Node
 * and on Workers.
 */
export function assetToResponse(asset: StoredAsset): Response {
  const headers = new Headers();
  if (asset.contentType) {
    headers.set("Content-Type", asset.contentType);
  }
  if (asset.contentLength !== undefined) {
    headers.set("Content-Length", asset.contentLength.toString());
  }
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  // User uploads are same-origin; keep an uploaded HTML/SVG file from running script.
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");

  const body = Readable.toWeb(asset.body) as ReadableStream;
  return new Response(body, { status: 200, headers });
}
