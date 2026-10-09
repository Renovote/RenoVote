// One-off: converts the bundled demo images in data/images to WebP (longest edge
// 1600px) and removes the PNG/JPEG originals. Re-running is a no-op once done.
//
//   bun scripts/convert-sample-assets.ts
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const DIR = path.resolve("data/images");
const MAX_EDGE = 1600;

let before = 0;
let after = 0;
for (const file of await readdir(DIR)) {
  if (!/\.(png|jpe?g)$/i.test(file)) continue;
  const source = path.join(DIR, file);
  const target = path.join(DIR, file.replace(/\.(png|jpe?g)$/i, ".webp"));
  // Line art stays crisp at a higher quality; photos take the usual setting.
  const quality = file.startsWith("floorplan") ? 90 : 80;
  await sharp(source).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true }).webp({ quality }).toFile(target);
  before += (await stat(source)).size;
  after += (await stat(target)).size;
  await rm(source);
  console.log(`${file} -> ${path.basename(target)}`);
}
console.log(`${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
