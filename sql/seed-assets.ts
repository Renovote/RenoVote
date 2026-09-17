import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_ASSETS } from "./demo-assets";
import { assetStorage } from "../server/storage/index";

const assetsRoot = fileURLToPath(new URL("../data/assets/", import.meta.url));

/** Seed story placeholders from data/assets through the configured adapter. */
export async function seedSampleAssets(options: { force?: boolean } = {}): Promise<void> {
  const { force = false } = options;
  let missingImages = 0;
  for (const asset of Object.values(SAMPLE_ASSETS)) {
    if (!force && await assetStorage.exists(asset.objectKey)) {
      continue;
    }
    let body: Buffer;
    try {
      body = await readFile(path.join(assetsRoot, asset.objectKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      missingImages++;
      continue;
    }
    await assetStorage.put({ key: asset.objectKey, body, contentType: asset.contentType });
  }
  if (missingImages > 0) {
    console.warn(`Skipped ${missingImages} missing demo image files; available images were seeded.`);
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
