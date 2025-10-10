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

const absoluteUrlPattern = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;

function buildAssetPath(key: string): string {
  const normalizedKey = key.replace(/^\/+/, "");
  const basePath = `/assets/${normalizedKey}`;
  return assetProxyBase ? `${assetProxyBase}${basePath}` : basePath;
}

export function buildAssetUrlFromKey(key: string): string {
  return buildAssetPath(key);
}

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) {
    return "";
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

  if (url.startsWith("/assets/")) {
    const key = url.slice("/assets/".length);
    return buildAssetPath(key);
  }

  if (storageBucket && url.startsWith(`/${storageBucket}/`)) {
    const key = url.slice(storageBucket.length + 2);
    return buildAssetPath(key);
  }

  if (storageBase && storageBucket) {
    const bucketBasePrefix = `${storageBase}/${storageBucket}/`;
    if (url.startsWith(bucketBasePrefix)) {
      const key = url.slice(bucketBasePrefix.length);
      return buildAssetPath(key);
    }
  }

  if (url.startsWith("/")) {
    const key = url.replace(/^\/+/, "");
    return buildAssetPath(key);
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
