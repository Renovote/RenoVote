import { Readable } from "node:stream";
import type { AssetStorageAdapter, PutAssetInput, StoredAsset } from "./asset-storage";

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

export class R2AssetStorage implements AssetStorageAdapter {
  async put({ key, body, contentType }: PutAssetInput): Promise<void> {
    await requireBucket().put(key, body, {
      httpMetadata: contentType ? { contentType } : undefined,
    });
  }

  async read(key: string): Promise<StoredAsset | null> {
    const object = await requireBucket().get(key);
    if (!object) return null;
    return {
      body: Readable.fromWeb(object.body as unknown as import("node:stream/web").ReadableStream),
      contentLength: object.size,
      contentType: object.httpMetadata?.contentType,
    };
  }

  async delete(key: string): Promise<void> {
    await requireBucket().delete(key);
  }

  async exists(key: string): Promise<boolean> {
    const head = await requireBucket().head(key);
    return head !== null;
  }
}
