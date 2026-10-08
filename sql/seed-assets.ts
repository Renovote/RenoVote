import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_ASSETS } from "./demo-assets";
import { assetStorage } from "../server/storage/index";
import { runtimeConfig } from "../server/config/runtime";

/**
 * Reads one demo image's bytes off local disk (dev/selfhost, where
 * ASSET_STORAGE_PROVIDER=local and data/images is this repo's own
 * checkout). Returns null for a missing file, same as a cache miss -
 * distinguished from a real read failure (permissions, disk error), which
 * still throws.
 */
async function readLocalAsset(objectKey: string): Promise<Buffer | null> {
  // Computed lazily, not at module load: import.meta.url isn't a usable
  // base URL in a bundled Cloudflare Workers script, and this path is never
  // reached there anyway (see the r2/s3 branch below) - but a module-scope
  // crash on import would still break the Worker before either fact
  // mattered. Confirmed by hand.
  const assetsRoot = fileURLToPath(new URL("../data/", import.meta.url));
  try {
    return await readFile(path.join(assetsRoot, objectKey));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Fetches one demo image's bytes from the shared, publicly-readable R2
 * bucket at runtimeConfig.sampleAssetsBaseUrl - what a commercial (r2/s3)
 * tenant uses instead of local disk, which it doesn't have. That bucket
 * holds the exact same files as data/images, uploaded there once (not from
 * inside a Worker - see the bucket's own setup notes) since a Worker has no
 * filesystem to read the originals from itself. A 404 there is the same
 * "not available, not an error" case as a missing local file.
 */
async function fetchSharedAsset(objectKey: string): Promise<Buffer | null> {
  const response = await fetch(`${runtimeConfig.sampleAssetsBaseUrl}/${objectKey}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Fetching shared demo asset "${objectKey}" failed (${response.status}).`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Seed bundled demo assets through the configured adapter. Resolves to how many
 * were unavailable at the source (0 means every demo image is now in storage).
 * The existence checks run concurrently: this runs during a cold start, where
 * 25 round trips one after another cost seconds. Downloads and uploads stay
 * sequential since each image is a couple of MB held in memory.
 */
export async function seedSampleAssets(options: { force?: boolean } = {}): Promise<number> {
  const { force = false } = options;
  const readSource = runtimeConfig.assets.provider === "local" ? readLocalAsset : fetchSharedAsset;
  const assets = Object.values(SAMPLE_ASSETS);
  const present = await Promise.all(assets.map((asset) => !force && assetStorage.exists(asset.objectKey)));
  let missingImages = 0;
  for (const [index, asset] of assets.entries()) {
    if (present[index]) continue;
    const body = await readSource(asset.objectKey);
    if (!body) {
      missingImages++;
      continue;
    }
    await assetStorage.put({ key: asset.objectKey, body, contentType: asset.contentType });
  }
  if (missingImages > 0) {
    console.warn(`Skipped ${missingImages} missing demo image(s); available images were seeded.`);
  }
  return missingImages;
}
