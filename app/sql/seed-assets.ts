import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_ASSETS } from "@shared/sample-assets";
import { assetStorage } from "../server/storage/index";

const assetsRoot = path.dirname(fileURLToPath(import.meta.url));

/** Seed bundled images through the configured adapter, never a provider SDK. */
export async function seedSampleAssets(options: { force?: boolean } = {}): Promise<void> {
  const { force = false } = options;
  for (const asset of Object.values(SAMPLE_ASSETS)) {
    if (!force && await assetStorage.exists(asset.objectKey)) {
      continue;
    }
    const body = await readFile(path.join(assetsRoot, asset.relativePath));
    await assetStorage.put({ key: asset.objectKey, body, contentType: asset.contentType });
  }
}

if (import.meta.url === process.argv[1]) {
  seedSampleAssets({ force: process.env.FORCE_SAMPLE_ASSET_UPLOAD === "true" })
    .then(() => console.log("Sample assets seeded."))
    .catch((error) => {
      console.error("Failed to seed sample assets:", error);
      process.exitCode = 1;
    });
}
