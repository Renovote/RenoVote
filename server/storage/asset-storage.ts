import type { Readable } from "node:stream";

export interface StoredAsset {
  body: Readable;
  // Set by adapters whose native body is already a web stream (R2), so the
  // HTTP layer can pass it straight through instead of converting it to a Node
  // Readable and back. `body` stays valid (lazily converted) for other callers.
  webBody?: ReadableStream;
  etag?: string;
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
