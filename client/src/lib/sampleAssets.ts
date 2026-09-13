import {
  SAMPLE_ASSET_OBJECT_KEYS,
  type SampleAssetKey,
} from "@/fixtures/sample-assets";
import { buildAssetUrlFromKey } from "./assetUrls";

const rawBase =
  (import.meta.env.VITE_PUBLIC_ASSET_BASE_URL as string | undefined) ?? "";
const assetBase = rawBase.replace(/\/$/, "");
const rawPrefix =
  (import.meta.env.VITE_PUBLIC_ASSET_PREFIX as string | undefined) ?? "";
const normalizedPrefix = rawPrefix
  .replace(/^\/+/, "")
  .replace(/\/+$/, "")
  .trim();
const assetPrefix = normalizedPrefix.length > 0 ? normalizedPrefix : undefined;

export function getSampleAssetUrl(key: SampleAssetKey): string {
  const objectKey = SAMPLE_ASSET_OBJECT_KEYS[key];
  const parts = [assetPrefix, objectKey].filter(Boolean);
  const relativeKey = parts.join("/");

  if (relativeKey) {
    return buildAssetUrlFromKey(relativeKey);
  }

  if (assetBase) {
    return `${assetBase}/${objectKey}`;
  }

  return "";
}

export const SAMPLE_ASSET_REGISTRY = SAMPLE_ASSET_OBJECT_KEYS;
export const hasSampleAssetBase = true;
