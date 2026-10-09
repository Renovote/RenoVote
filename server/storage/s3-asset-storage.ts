import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import type { AssetStorageAdapter, ListAssetsInput, ListAssetsResult, PutAssetInput, StoredAsset } from "./asset-storage";

export interface S3AssetStorageOptions {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export class S3AssetStorage implements AssetStorageAdapter {
  private readonly client: S3Client;

  constructor(private readonly options: S3AssetStorageOptions) {
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: Boolean(options.endpoint),
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    });
  }

  async put({ key, body, contentType }: PutAssetInput): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.options.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  async read(key: string, range?: string): Promise<StoredAsset | null> {
    try {
      const object = await this.client.send(new GetObjectCommand({ Bucket: this.options.bucket, Key: key, ...(range ? { Range: range } : {}) }));
      if (!object.Body) return null;
      const body = object.Body instanceof Readable
        ? object.Body
        : Readable.fromWeb(object.Body as unknown as import("node:stream/web").ReadableStream);
      return {
        body,
        contentLength: object.ContentLength,
        contentType: object.ContentType,
        contentRange: object.ContentRange,
      };
    } catch (error: any) {
      if (range && (error?.$metadata?.httpStatusCode === 416 || error?.name === "InvalidRange")) return this.read(key);
      if (error?.$metadata?.httpStatusCode === 404 || error?.name === "NoSuchKey") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: key }));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.options.bucket, Key: key }));
      return true;
    } catch (error: any) {
      if (error?.$metadata?.httpStatusCode === 404 || error?.name === "NotFound" || error?.name === "NoSuchKey") return false;
      throw error;
    }
  }

  async list({ prefix, cursor, limit = 1000 }: ListAssetsInput = {}): Promise<ListAssetsResult> {
    const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.options.bucket, Prefix: prefix, ContinuationToken: cursor, MaxKeys: limit }));
    return {
      objects: (page.Contents ?? []).flatMap((object) => object.Key ? [{ key: object.Key, size: object.Size ?? 0, uploadedAt: object.LastModified ?? new Date(0) }] : []),
      cursor: page.IsTruncated ? page.NextContinuationToken : undefined,
    };
  }
}
