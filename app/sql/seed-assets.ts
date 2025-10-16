import { fileURLToPath } from "node:url";
import { readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { SAMPLE_ASSETS } from "@shared/sample-assets";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsRoot = path.resolve(__dirname);
const defaultBucketPrefix = (process.env.BUCKET_PREFIX ?? "tenant").toLowerCase();

interface BucketMetadata {
  bucketId: string;
  bucketName: string;
}

async function getOrCreateBucketMetadata(): Promise<BucketMetadata> {
  try {
    await access(idStorePath);
    const raw = await readFile(idStorePath, "utf8");
    const data = JSON.parse(raw) as Partial<BucketMetadata>;
    if (data?.bucketName && data?.bucketId) {
      return { bucketId: data.bucketId, bucketName: data.bucketName };
    }
    if (data?.bucketId) {
      const bucketName = `${defaultBucketPrefix}-${data.bucketId}`;
      const metadata = { bucketId: data.bucketId, bucketName };
      await writeFile(idStorePath, JSON.stringify(metadata, null, 2));
      return metadata;
    }
  } catch {
    // ignore missing file
  }

  const bucketId = crypto.randomUUID();
  const bucketName = `${defaultBucketPrefix}-${bucketId}`;
  const metadata = { bucketId, bucketName };
  await writeFile(idStorePath, JSON.stringify(metadata, null, 2));
  return metadata;
}
const idStorePath = path.resolve(__dirname, "bucket-id.json");

function isConnectionError(error: unknown): boolean {
  const code = (error as { code?: string } | undefined)?.code ?? "";
  if (typeof code === "string" && code.length > 0) {
    const normalized = code.toUpperCase();
    if (
      normalized === "ECONNREFUSED" ||
      normalized === "EHOSTUNREACH" ||
      normalized === "ENOTFOUND" ||
      normalized === "EAI_AGAIN"
    ) {
      return true;
    }
  }

  const message =
    error instanceof Error ? error.message : (error as { message?: string })?.message;
  if (!message) {
    return false;
  }
  return /ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN/i.test(message);
}

function isNotFoundError(error: unknown): boolean {
  const status = (error as { $metadata?: { httpStatusCode?: number } } | undefined)
    ?.$metadata?.httpStatusCode;
  if (status === 404) {
    return true;
  }
  const code = (error as { code?: string; Code?: string } | undefined)?.code ?? (
    error as { code?: string; Code?: string } | undefined
  )?.Code;
  if (typeof code === "string") {
    const normalized = code.toUpperCase();
    return normalized === "NOTFOUND" || normalized === "NOSUCHBUCKET";
  }
  return false;
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForObjectStorage(
  client: S3Client,
  bucket: string,
): Promise<void> {
  const maxAttempts =
    Number(process.env.OBJECT_STORAGE_WAIT_ATTEMPTS ?? "10") || 10;
  const delayMs =
    Number(process.env.OBJECT_STORAGE_WAIT_DELAY_MS ?? "1000") || 1000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
      return;
    } catch (error) {
      const shouldRetry = isConnectionError(error) || isNotFoundError(error);
      if (!shouldRetry || attempt === maxAttempts) {
        throw error;
      }

      const waitTime = delayMs * attempt;
      if (attempt === 1) {
        console.info(
          `Waiting for object storage at attempt ${attempt}/${maxAttempts}...`,
        );
      } else {
        console.info(
          `Retrying object storage check (${attempt}/${maxAttempts}) in ${waitTime}ms...`,
        );
      }
      await sleep(waitTime);
    }
  }
}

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
  const maxAttempts =
    Number(process.env.OBJECT_STORAGE_BUCKET_ATTEMPTS ?? "5") || 5;
  const delayMs =
    Number(process.env.OBJECT_STORAGE_BUCKET_DELAY_MS ?? "1000") || 1000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      console.info(`Created bucket ${bucket}.`);
      return;
    } catch (error) {
      const name = (error as { name?: string } | undefined)?.name ?? "";
      const message =
        error instanceof Error ? error.message.toLowerCase() : String(error);
      if (
        name === "BucketAlreadyOwnedByYou" ||
        name === "BucketAlreadyExists" ||
        message.includes("bucket already owned by you") ||
        message.includes("bucket already exists")
      ) {
        return;
      }

      const shouldRetry = isConnectionError(error) || isNotFoundError(error);
      if (!shouldRetry || attempt === maxAttempts) {
        throw error;
      }

      const waitTime = delayMs * attempt;
      console.info(
        `Retrying bucket creation (${attempt}/${maxAttempts}) in ${waitTime}ms...`,
      );
      await sleep(waitTime);
    }
  }
}

async function putObjectWithRetry(
  client: S3Client,
  params: {
    bucket: string;
    key: string;
    body: Buffer;
    contentType: string;
  },
): Promise<void> {
  const maxAttempts =
    Number(process.env.OBJECT_STORAGE_UPLOAD_ATTEMPTS ?? "5") || 5;
  const delayMs =
    Number(process.env.OBJECT_STORAGE_UPLOAD_DELAY_MS ?? "1000") || 1000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: params.bucket,
          Key: params.key,
          Body: params.body,
          ACL: "public-read",
          ContentType: params.contentType,
        }),
      );
      return;
    } catch (error) {
      const shouldRetry =
        isConnectionError(error) || isNotFoundError(error);

      if (!shouldRetry || attempt === maxAttempts) {
        throw error;
      }

      const waitTime = delayMs * attempt;
      console.info(
        `Retrying object upload (${attempt}/${maxAttempts}) for ${params.key} in ${waitTime}ms...`,
      );
      await sleep(waitTime);
    }
  }
}

export async function seedSampleAssets(options: { force?: boolean } = {}) {
  const { force = false } = options;
  const client = buildS3Client();
  const { bucketId, bucketName } = await getOrCreateBucketMetadata();
  process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID = bucketName;

  await ensureBucketExists(client, bucketName);
  await waitForObjectStorage(client, bucketName);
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
            Bucket: bucketName,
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

    await putObjectWithRetry(client, {
      bucket: bucketName,
      key,
      body: Body,
      contentType: asset.contentType,
    });
    console.log(`Uploaded sample asset to ${bucketName}/${key}`);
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
