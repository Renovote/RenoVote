// Puts the bundled sample images into a client build directory, so they ship in
// the release's client tarball and land in each tenant's own R2 bucket.
//
//   bun scripts/package-sample-assets.ts <client-build-dir>
//
// Why: a commercial (r2) tenant runs in a Cloudflare Worker with no filesystem,
// so data/images is not there to read. The control plane (openstarterkit)
// already uploads every file in renovote-client-<tag>.tar.gz into the tenant's
// bucket, under the path it has in the archive, before the Worker goes live. A
// file at images/<name>.webp in the archive is therefore an object with the
// key images/<name>.webp in the bucket, which is exactly the key SAMPLE_ASSETS
// names, so sql/seed-assets.ts finds it already in storage and has nothing to
// fetch. The shared public bucket (SAMPLE_ASSETS_BASE_URL) stays as the
// fallback for a tenant that has not been updated to a release carrying them.
//
// The file set comes from SAMPLE_ASSETS, not from a glob of data/images: what
// the app asks for is what ships, and an image the app asks for that is
// missing, empty or not the format it claims fails the release instead of
// producing a workspace with broken sample photos. Used by
// .github/workflows/release-worker.yml.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SAMPLE_ASSETS } from "../sql/demo-assets";

type SampleAssets = Record<string, { objectKey: string; contentType: string }>;

export interface SampleAssetFile {
  objectKey: string;
  source: string;
}

/** An object key that stays inside the archive: relative, no "." or ".." segments. */
function isSafeKey(key: string): boolean {
  return key.length > 0 && !key.startsWith("/") && key.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** True when the bytes are what the declared type says they are. Only formats the app ships are known. */
function matchesContentType(bytes: Buffer, contentType: string): boolean {
  if (contentType === "image/webp") {
    return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  }
  return true;
}

/**
 * Resolves every sample asset to its file under `dataDir`, and reports what is
 * wrong with any that cannot ship: missing, empty, a key that escapes the
 * archive, or bytes that are not the declared format.
 */
export function sampleAssetFiles(
  dataDir = resolve("data"),
  assets: SampleAssets = SAMPLE_ASSETS,
): { files: SampleAssetFile[]; problems: string[] } {
  const files: SampleAssetFile[] = [];
  const problems: string[] = [];
  for (const { objectKey, contentType } of Object.values(assets)) {
    if (!isSafeKey(objectKey)) {
      problems.push(`"${objectKey}" is not a safe object key.`);
      continue;
    }
    const source = join(dataDir, objectKey);
    if (!existsSync(source)) {
      problems.push(`${objectKey}: missing (${source}).`);
      continue;
    }
    if (statSync(source).size === 0) {
      problems.push(`${objectKey}: empty file.`);
      continue;
    }
    if (!matchesContentType(readFileSync(source), contentType)) {
      problems.push(`${objectKey}: not a valid ${contentType} file.`);
      continue;
    }
    files.push({ objectKey, source });
  }
  return { files, problems };
}

/** Copies the sample images into `outDir` at their object keys. Returns the keys written. */
export function packageSampleAssets(
  outDir: string,
  dataDir = resolve("data"),
  assets: SampleAssets = SAMPLE_ASSETS,
): { copied: string[]; problems: string[] } {
  const { files, problems } = sampleAssetFiles(dataDir, assets);
  if (problems.length) return { copied: [], problems };
  for (const { objectKey, source } of files) {
    const target = join(outDir, objectKey);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
  return { copied: files.map((file) => file.objectKey), problems };
}

// --- CLI ---------------------------------------------------------------

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2];
  if (!outDir) {
    console.error("Usage: bun scripts/package-sample-assets.ts <client-build-dir>");
    process.exit(2);
  }
  const { copied, problems } = packageSampleAssets(resolve(outDir));
  if (problems.length) {
    console.error(`${problems.length} sample asset problem(s):\n`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`Packaged ${copied.length} sample image(s) into ${outDir}.`);
}
