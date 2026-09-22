import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_ASSETS } from "./demo-assets";
import { assetStorage } from "../server/storage/index";

/** Seed bundled demo assets from data/images through the configured adapter. */
export async function seedSampleAssets(options: { force?: boolean } = {}): Promise<void> {
  const { force = false } = options;
  // Computed lazily, not at module load: import.meta.url isn't a usable
  // base URL in a bundled Cloudflare Workers script, and this whole
  // function — reading demo images off local disk — is dev/selfhost-only
  // and never actually called in a real Workers deploy anyway (D1/R2
  // tenants seed via SEED_ADMIN_EMAIL/PASSWORD, not demo assets). Computing
  // this at module scope crashed the Worker on import even though the
  // function itself is never reached there.
  const assetsRoot = fileURLToPath(new URL("../data/", import.meta.url));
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
