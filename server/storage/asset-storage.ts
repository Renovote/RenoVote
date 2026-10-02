import type { Readable } from "node:stream";

export interface StoredAsset {
  body: Readable;
  contentLength?: number;
  contentType?: string;
  contentRange?: string;
}

export interface PutAssetInput {
  key: string;
  body: Buffer;
  contentType?: string;
}

export interface AssetStorageAdapter {
  put(input: PutAssetInput): Promise<void>;
  read(key: string, range?: string): Promise<StoredAsset | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
