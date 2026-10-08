import { Readable } from "node:stream";
import type { StoredAsset } from "../../storage/asset-storage";
import { parseByteRange } from "../../storage/byte-range";

/**
 * Turns a StoredAsset (Node Readable body, from any AssetStorageAdapter —
 * local disk, S3, or R2) into a Fetch Response, replacing the Express route's
 * manual object.body.pipe(res). Readable.toWeb works the same way on Node
 * and on Workers.
 */
// True when the browser already holds this exact version (If-None-Match, weak or strong).
function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((candidate) => candidate.trim().replace(/^W\//, "") === `"${etag}"`);
}

export function assetToResponse(asset: StoredAsset, rangeHeader?: string, ifNoneMatch?: string): Response {
  const headers = new Headers();
  if (asset.contentType) {
    headers.set("Content-Type", asset.contentType);
  }
  if (asset.contentLength !== undefined) {
    headers.set("Content-Length", asset.contentLength.toString());
  }
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  if (asset.etag) {
    headers.set("ETag", `"${asset.etag}"`);
  }
  // User uploads are same-origin; keep an uploaded HTML/SVG file from running script.
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");

  if (asset.etag && !rangeHeader && etagMatches(ifNoneMatch, asset.etag)) {
    void asset.webBody?.cancel();
    headers.delete("Content-Length");
    headers.delete("Content-Type");
    return new Response(null, { status: 304, headers });
  }

  if (asset.contentRange) {
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Range", asset.contentRange);
    return new Response(asset.webBody ?? (Readable.toWeb(asset.body) as ReadableStream), { status: 206, headers });
  }
  if (asset.webBody && (asset.contentLength === undefined || !rangeHeader)) {
    headers.set("Accept-Ranges", "bytes");
    return new Response(asset.webBody, { status: 200, headers });
  }
  if (asset.contentLength !== undefined) {
    headers.set("Accept-Ranges", "bytes");
    if (rangeHeader) {
      const range = parseByteRange(rangeHeader, asset.contentLength);
      if (!range) {
        asset.body.destroy();
        headers.set("Content-Range", `bytes */${asset.contentLength}`);
        headers.delete("Content-Length");
        return new Response(null, { status: 416, headers });
      }
      headers.set("Content-Range", `bytes ${range.start}-${range.end}/${asset.contentLength}`);
      headers.set("Content-Length", String(range.end - range.start + 1));
      // Fallback for adapters without native ranged reads. Never buffer the file.
      async function* slice() {
        let offset = 0;
        for await (const chunk of asset.body) {
          const bytes = Buffer.from(chunk);
          const start = Math.max(0, range!.start - offset);
          const end = Math.min(bytes.length, range!.end + 1 - offset);
          if (end > start) yield bytes.subarray(start, end);
          offset += bytes.length;
          if (offset > range!.end) break;
        }
      }
      return new Response(Readable.toWeb(Readable.from(slice())) as ReadableStream, { status: 206, headers });
    }
  }

  const body = Readable.toWeb(asset.body) as ReadableStream;
  return new Response(body, { status: 200, headers });
}
