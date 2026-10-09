// Build-time stand-in for "@aws-sdk/client-s3" in the Cloudflare Workers
// bundle — see pg.ts in this directory for why. ASSET_STORAGE_PROVIDER is
// always r2 on Workers (a native R2 binding, not the S3-compatible path),
// so server/storage/s3-asset-storage.ts is never actually reached there.
class Unavailable {
  constructor() {
    throw new Error(
      "@aws-sdk/client-s3 is not available in the Cloudflare Workers build — ASSET_STORAGE_PROVIDER must be r2 there.",
    );
  }
}

export class S3Client extends Unavailable {}
export class GetObjectCommand extends Unavailable {}
export class HeadObjectCommand extends Unavailable {}
export class PutObjectCommand extends Unavailable {}
export class DeleteObjectCommand extends Unavailable {}
export class ListObjectsV2Command extends Unavailable {}
