import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_ASSETS } from "./demo-assets";
import { assetStorage } from "../server/storage/index";
import { runtimeConfig } from "../server/config/runtime";

/** Seed bundled demo assets from data/images through the configured adapter. */
export async function seedSampleAssets(options: { force?: boolean } = {}): Promise<void> {
  const { force = false } = options;
  // This reads demo images off LOCAL DISK - meaningless on r2/s3 (a
  // commercial Workers tenant has no filesystem to read from at all), and
  // this was still being called there despite the intent below: every
  // single commercial tenant's first boot was throwing "Invalid URL
  // string" out of the `new URL()` two lines down and swallowing it in the
  // caller's try/catch (sql/seed.ts), confirmed by hand against a real
  // tenant - the sample project's images were never seeded, no error ever
  // surfaced anywhere a person would see it, and every single deploy paid
  // this same failed attempt on every single boot for no reason. Skipping
  // outright when the provider isn't "local" is what "never actually
  // called in a real Workers deploy anyway" (the reasoning that was already
  // here for computing assetsRoot lazily) was supposed to mean.
  //
  // This does not make sample images appear on a commercial tenant - it
  // only stops pretending an attempt that can never succeed there is being
  // made. Getting real sample images onto r2/s3 needs them bundled into the
  // product's own release artifact and uploaded through openstarterkit's
  // existing asset-upload pipeline at provision time, not seeded from a
  // local directory a Worker was never going to have.
  if (runtimeConfig.assets.provider !== "local") return;
  // Computed lazily, not at module load: import.meta.url isn't a usable
  // base URL in a bundled Cloudflare Workers script. Computing this at
  // module scope crashed the Worker on import even before the guard above
  // existed to stop the function body itself from running there.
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
