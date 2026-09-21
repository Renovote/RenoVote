import { runtimeConfig } from "../config/runtime";
import type { AssetStorageAdapter } from "./asset-storage";
import { LocalAssetStorage } from "./local-asset-storage";
import { S3AssetStorage } from "./s3-asset-storage";
import { R2AssetStorage } from "./r2-asset-storage";

function createAssetStorage(): AssetStorageAdapter {
  if (runtimeConfig.assets.provider === "local") {
    return new LocalAssetStorage(runtimeConfig.assets.directory);
  }

  if (runtimeConfig.assets.provider === "r2") {
    // Binding is supplied later by the Worker entrypoint via bindR2Bucket(env.ASSETS_BUCKET).
    return new R2AssetStorage();
  }

  const { endpoint, region, bucket, accessKeyId, secretAccessKey } = runtimeConfig.assets.s3;
  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("S3 asset storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.");
  }
  return new S3AssetStorage({ endpoint, region, bucket, accessKeyId, secretAccessKey });
}

export const assetStorage = createAssetStorage();
export { bindR2Bucket } from "./r2-asset-storage";
export type { AssetStorageAdapter, PutAssetInput, StoredAsset } from "./asset-storage";
