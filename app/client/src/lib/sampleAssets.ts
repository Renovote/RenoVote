import {
  SAMPLE_ASSETS,
  type SampleAssetKey,
  buildSampleAssetUrl,
} from "@shared/sample-assets";

const rawBase =
  (import.meta.env.VITE_PUBLIC_ASSET_BASE_URL as string | undefined) ?? "";
const assetBase = rawBase.replace(/\/$/, "");

export function getSampleAssetUrl(key: SampleAssetKey): string {
  if (!assetBase) {
    return "";
  }
  return buildSampleAssetUrl(key, assetBase);
}

export const SAMPLE_ASSET_REGISTRY = SAMPLE_ASSETS;
export const hasSampleAssetBase = Boolean(assetBase);
