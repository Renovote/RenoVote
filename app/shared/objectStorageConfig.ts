export interface ObjectStorageCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface ObjectStorageConfig {
  endpoint?: string;
  region: string;
  credentials?: ObjectStorageCredentials;
  rawEndpoint?: string;
}

function tryParseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function resolveObjectStorageConfig(
  env: NodeJS.ProcessEnv = process.env,
): ObjectStorageConfig {
  const rawEndpoint =
    env.R2_ENDPOINT ?? env.SEAWEEDFS_S3_ENDPOINT ?? env.OBJECT_STORAGE_ENDPOINT;
  const trimmedEndpoint = rawEndpoint?.trim() ?? "";

  const region =
    env.R2_REGION ?? env.SEAWEEDFS_REGION ?? env.OBJECT_STORAGE_REGION ?? "us-east-1";

  let accessKeyId =
    env.R2_ACCESS_KEY_ID ?? env.SEAWEEDFS_ACCESS_KEY ?? env.OBJECT_STORAGE_ACCESS_KEY;
  let secretAccessKey =
    env.R2_SECRET_ACCESS_KEY ?? env.SEAWEEDFS_SECRET_KEY ?? env.OBJECT_STORAGE_SECRET_KEY;

  let sanitizedEndpoint = trimmedEndpoint;

  if (trimmedEndpoint) {
    let parsed = tryParseUrl(trimmedEndpoint);

    if (!parsed && !trimmedEndpoint.includes("://")) {
      parsed = tryParseUrl(`http://${trimmedEndpoint}`);
    }

    if (parsed) {
      if (!accessKeyId && parsed.username) {
        accessKeyId = decodeURIComponent(parsed.username);
      }
      if (!secretAccessKey && parsed.password) {
        secretAccessKey = decodeURIComponent(parsed.password);
      }

      if (parsed.protocol === "s3:") {
        parsed.protocol = "http:";
      }

      parsed.username = "";
      parsed.password = "";

      sanitizedEndpoint = parsed.toString();
    }
  }

  const normalizedEndpoint = sanitizedEndpoint.replace(/\/$/, "");

  const credentials =
    accessKeyId && secretAccessKey
      ? { accessKeyId, secretAccessKey }
      : undefined;

  return {
    endpoint: normalizedEndpoint || undefined,
    region: region.trim() || "us-east-1",
    credentials,
    rawEndpoint: trimmedEndpoint || undefined,
  };
}
