import { Readable } from "node:stream";
import { parseByteRange } from "./byte-range";
import type { AssetStorageAdapter, ListAssetsInput, ListAssetsResult, PutAssetInput, StoredAsset } from "./asset-storage";

// Like D1 (see server/db.ts), an R2 bucket is a per-Worker binding handed to
// us at runtime, not a connection string available at module load — so this
// adapter reads a module-level binding that the Worker entrypoint sets once
// via bindR2Bucket(env.ASSETS_BUCKET) before handling any request.
let bucket: R2Bucket | undefined;

export function bindR2Bucket(binding: R2Bucket): void {
  bucket = binding;
}

function requireBucket(): R2Bucket {
  if (!bucket) {
    throw new Error(
      "R2 bucket not bound. On Cloudflare Workers, call bindR2Bucket(env.ASSETS_BUCKET) before handling requests.",
    );
  }
  return bucket;
}

// For server/http/lib/r2-static.ts, which serves the built client bundle
// (index.html, /assets/<hash>.js|css) out of this same bucket — a distinct
// concern from AssetStorageAdapter's user-upload semantics, but the same
// underlying binding, bound once by the same bindR2Bucket call above.
export function getBoundR2Bucket(): R2Bucket | undefined {
  return bucket;
}

// `body` converts to a Node Readable only if something asks for it (rollback
// snapshots in removeManagedAssets); the HTTP path uses `webBody` directly and
// never pays for the conversion.
function r2Asset(object: R2ObjectBody, fields: Omit<StoredAsset, "body" | "webBody" | "etag">): StoredAsset {
  return {
    ...fields,
    webBody: object.body,
    etag: object.etag,
    get body() {
      return Readable.fromWeb(object.body as unknown as import("node:stream/web").ReadableStream);
    },
  };
}

export class R2AssetStorage implements AssetStorageAdapter {
  async put({ key, body, contentType }: PutAssetInput): Promise<void> {
    await requireBucket().put(key, body, {
      httpMetadata: contentType ? { contentType } : undefined,
    });
  }

  async read(key: string, rangeHeader?: string): Promise<StoredAsset | null> {
    const store = requireBucket();
    // Ranged reads (video seeking) are done by R2 itself: the object is never
    // pulled through the Worker in full just to slice it.
    if (rangeHeader) {
      const head = await store.head(key);
      if (!head) return null;
      const range = parseByteRange(rangeHeader, head.size);
      if (range) {
        const object = await store.get(key, { range: { offset: range.start, length: range.end - range.start + 1 } });
        if (!object) return null;
        return r2Asset(object, {
          contentLength: range.end - range.start + 1,
          contentType: object.httpMetadata?.contentType ?? head.httpMetadata?.contentType,
          contentRange: `bytes ${range.start}-${range.end}/${head.size}`,
        });
      }
    }
    const object = await store.get(key);
    if (!object) return null;
    return r2Asset(object, { contentLength: object.size, contentType: object.httpMetadata?.contentType });
  }

  async delete(key: string): Promise<void> {
    await requireBucket().delete(key);
  }

  async exists(key: string): Promise<boolean> {
    const head = await requireBucket().head(key);
    return head !== null;
  }

  async list({ prefix, cursor, limit = 1000 }: ListAssetsInput = {}): Promise<ListAssetsResult> {
    const page = await requireBucket().list({ prefix, cursor, limit });
    return {
      objects: page.objects.map((object) => ({ key: object.key, size: object.size, uploadedAt: object.uploaded })),
      cursor: page.truncated ? page.cursor : undefined,
    };
  }
}
