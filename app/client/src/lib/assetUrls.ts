const rawBase =
  (import.meta.env.VITE_PUBLIC_ASSET_BASE_URL as string | undefined) ?? "";
const assetBase = rawBase.replace(/\/$/, "");
const storageBaseRaw =
  (import.meta.env.VITE_OBJECT_STORAGE_BASE_URL as string | undefined) ?? "";
const storageBase = storageBaseRaw.replace(/\/$/, "");
const storageBucketRaw =
  (import.meta.env.VITE_OBJECT_STORAGE_BUCKET as string | undefined) ?? "";
const storageBucket = storageBucketRaw.replace(/^\/+/, "").replace(/\/+$/, "");
const assetProxyBaseRaw =
  (import.meta.env.VITE_ASSET_PROXY_BASE_URL as string | undefined) ?? "";
const assetProxyBase = assetProxyBaseRaw.replace(/\/$/, "");
const realStorageEnabled =
  (import.meta.env.VITE_REAL_STORAGE_ENABLED as string | undefined)?.toLowerCase() === "true";

const absoluteUrlPattern = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;

function buildAssetPath(key: string): string {
  const normalizedKey = key.replace(/^\/+/, "");

  if (realStorageEnabled) {
    const basePath = `/assets/${normalizedKey}`;
    return assetProxyBase ? `${assetProxyBase}${basePath}` : basePath;
  }

  if (assetBase) {
    return `${assetBase}/${normalizedKey}`;
  }

  if (storageBase && storageBucket) {
    return `${storageBase}/${storageBucket}/${normalizedKey}`;
  }

  return normalizedKey;
}

function tryResolveStorageUrl(value: string): string | null {
  if (!realStorageEnabled || !storageBucket) {
    return null;
  }

  if (value.startsWith(`/${storageBucket}/`)) {
    const key = value.slice(storageBucket.length + 2);
    return buildAssetPath(key);
  }

  if (storageBase) {
    const bucketBasePrefix = `${storageBase}/${storageBucket}/`;
    if (value.startsWith(bucketBasePrefix)) {
      const key = value.slice(bucketBasePrefix.length);
      return buildAssetPath(key);
    }

    const basePrefix = `${storageBase}/`;
    if (value.startsWith(basePrefix)) {
      const remainder = value.slice(basePrefix.length);
      const slashIndex = remainder.indexOf("/");
      if (slashIndex !== -1) {
        const key = remainder.slice(slashIndex + 1);
        if (key) {
          return buildAssetPath(key);
        }
      }
    }
  }

  if (value.startsWith("/")) {
    const trimmed = value.replace(/^\/+/, "");
    const slashIndex = trimmed.indexOf("/");
    if (slashIndex !== -1) {
      const key = trimmed.slice(slashIndex + 1);
      if (key) {
        return buildAssetPath(key);
      }
    }
  }

  return null;
}

function tryResolveAssetBase(value: string): string | null {
  if (!realStorageEnabled || !assetBase) {
    return null;
  }

  const assetBasePrefix = `${assetBase}/`;
  if (value.startsWith(assetBasePrefix)) {
    const key = value.slice(assetBasePrefix.length);
    return buildAssetPath(key);
  }

  return null;
}

export function buildAssetUrlFromKey(key: string): string {
  return buildAssetPath(key);
}

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) {
    return "";
  }

  if (realStorageEnabled) {
    const storageResolved = tryResolveStorageUrl(url);
    if (storageResolved) {
      return storageResolved;
    }

    const assetBaseResolved = tryResolveAssetBase(url);
    if (assetBaseResolved) {
      return assetBaseResolved;
    }

    if (url.startsWith("/assets/")) {
      const key = url.slice("/assets/".length);
      return buildAssetPath(key);
    }

    if (url.startsWith("/")) {
      const key = url.replace(/^\/+/, "");
      return buildAssetPath(key);
    }
  }

  if (absoluteUrlPattern.test(url) || url.startsWith("data:")) {
    return url;
  }

  if (url.startsWith("//")) {
    if (typeof window !== "undefined" && window.location) {
      return `${window.location.protocol}${url}`;
    }
    return `https:${url}`;
  }

  if (!realStorageEnabled) {
    if (assetBase && url.startsWith("/")) {
      return `${assetBase}${url}`;
    }
    if (!assetBase && url.startsWith("/")) {
      return url;
    }
  }

  const normalized = url.replace(/^\/+/, "");
  if (normalized) {
    return buildAssetPath(normalized);
  }

  if (assetBase) {
    return assetBase;
  }

  return url;
}
