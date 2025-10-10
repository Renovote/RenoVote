import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  CreateBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { SAMPLE_ASSETS } from "@shared/sample-assets";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsRoot = path.resolve(__dirname);

function buildS3Client() {
  const endpoint = process.env.R2_ENDPOINT ?? process.env.SEAWEEDFS_S3_ENDPOINT;
  const accessKeyId =
    process.env.R2_ACCESS_KEY_ID ?? process.env.SEAWEEDFS_ACCESS_KEY;
  const secretAccessKey =
    process.env.R2_SECRET_ACCESS_KEY ?? process.env.SEAWEEDFS_SECRET_KEY;
  const region = process.env.SEAWEEDFS_REGION ?? "us-east-1";

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Missing object storage configuration. Ensure R2_* or SEAWEEDFS_* environment variables are set.",
    );
  }

  return new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

async function ensureBucketExists(
  client: S3Client,
  bucket: string,
): Promise<void> {
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    // eslint-disable-next-line no-empty
  } catch (error) {
    const name = (error as { name?: string } | undefined)?.name ?? "";
    const message =
      error instanceof Error ? error.message.toLowerCase() : String(error);
    if (
      name !== "BucketAlreadyOwnedByYou" &&
      name !== "BucketAlreadyExists" &&
      !message.includes("bucket already owned by you") &&
      !message.includes("bucket already exists")
    ) {
      throw error;
    }
  }
}

export async function seedSampleAssets(options: { force?: boolean } = {}) {
  const { force = false } = options;
  const bucket =
    process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID ??
    process.env.SEAWEEDFS_PUBLIC_BUCKET;

  if (!bucket) {
    throw new Error(
      "DEFAULT_OBJECT_STORAGE_BUCKET_ID (or SEAWEEDFS_PUBLIC_BUCKET) must be set to seed sample assets.",
    );
  }

  const client = buildS3Client();
  await ensureBucketExists(client, bucket);
  const prefix = (
    process.env.OBJECT_STORAGE_PREFIX ?? process.env.PRIVATE_OBJECT_DIR ?? ""
  )
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");

  for (const asset of Object.values(SAMPLE_ASSETS)) {
    const localPath = path.join(assetsRoot, asset.relativePath);
    const key = prefix ? `${prefix}/${asset.objectKey}` : asset.objectKey;
    if (!force) {
      try {
        await client.send(
          new HeadObjectCommand({
            Bucket: bucket,
            Key: key,
          }),
        );
        continue; // Already uploaded
      } catch (error) {
        const message =
          error instanceof Error ? error.message.toLowerCase() : String(error);
        if (!message.includes("not found") && !message.includes("404")) {
          // Different failure
          throw error;
        }
      }
    }

    const Body = await readFile(localPath);

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body,
        ACL: "public-read",
        ContentType: asset.contentType,
      }),
    );
    console.log(`Uploaded sample asset to ${bucket}/${key}`);
  }
}

if (import.meta.url === process.argv[1]) {
  const force = process.env.FORCE_SAMPLE_ASSET_UPLOAD === "true";
  seedSampleAssets({ force })
    .then(() => {
      console.log("Sample assets seeded.");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Failed to seed sample assets:", error);
      process.exit(1);
    });
}
