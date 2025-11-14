const rawConnectionString = process.env.OBJECT_STORAGE_CONNECTION_STRING || "";
const testMode =
  (process.env.TEST_MODE ?? process.env.VITE_TEST_MODE ?? "").toLowerCase() === "true" ||
  (process.env.TEST_MODE ?? process.env.VITE_TEST_MODE ?? "") === "1";

function applyConnectionString(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const bucket = parsed.pathname.replace(/^\/+/, "");
    if (!bucket) {
      throw new Error("Connection string is missing a bucket segment");
    }
    const endpoint = `${parsed.protocol}//${parsed.host}`;
    const accessKeyId = decodeURIComponent(parsed.username || "");
    const secretAccessKey = decodeURIComponent(parsed.password || "");

    if (endpoint) {
      process.env.R2_ENDPOINT = endpoint;
    }
    if (accessKeyId) {
      process.env.R2_ACCESS_KEY_ID = accessKeyId;
    }
    if (secretAccessKey) {
      process.env.R2_SECRET_ACCESS_KEY = secretAccessKey;
    }
    if (!process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID) {
      process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID = bucket;
    }

    const region = parsed.searchParams.get("region");
    if (region && !process.env.R2_REGION) {
      process.env.R2_REGION = region;
    }

    const publicUrl = parsed.searchParams.get("publicUrl");
    if (publicUrl && !process.env.R2_PUBLIC_URL) {
      process.env.R2_PUBLIC_URL = publicUrl.replace(/\/$/, "");
    }

    const proxyBase = parsed.searchParams.get("assetProxy");
    if (proxyBase && !process.env.ASSET_PROXY_BASE_URL) {
      process.env.ASSET_PROXY_BASE_URL = proxyBase.replace(/\/$/, "");
    }

    const prefix = parsed.searchParams.get("prefix");
    if (prefix) {
      const normalized = prefix.replace(/^\/+/, "").replace(/\/+$/, "");
      if (normalized) {
        if (!process.env.OBJECT_STORAGE_PREFIX) {
          process.env.OBJECT_STORAGE_PREFIX = normalized;
        }
        if (!process.env.PRIVATE_OBJECT_DIR) {
          process.env.PRIVATE_OBJECT_DIR = normalized;
        }
      }
    }

    return true;
  } catch (error) {
    console.warn("Failed to parse OBJECT_STORAGE_CONNECTION_STRING:", error);
    return false;
  }
}

const connectionApplied = !testMode && rawConnectionString ? applyConnectionString(rawConnectionString) : false;

const legacyConfigured = Boolean(
  process.env.R2_ENDPOINT &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    (process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID || process.env.SEAWEEDFS_PUBLIC_BUCKET),
);

const realStorageEnabled = !testMode && (connectionApplied || legacyConfigured);

process.env.REAL_STORAGE_ENABLED = realStorageEnabled ? "true" : "false";
if (!process.env.VITE_REAL_STORAGE_ENABLED) {
  process.env.VITE_REAL_STORAGE_ENABLED = process.env.REAL_STORAGE_ENABLED;
}

if (process.env.DEBUG_OBJECT_STORAGE === "true") {
  console.info(
    `[storage] mode=${realStorageEnabled ? "real" : "stub"} testMode=${testMode} endpoint=${process.env.R2_ENDPOINT ?? ""} bucket=${process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID ?? ""}`,
  );
}

export const isRealStorageEnabled = realStorageEnabled;
