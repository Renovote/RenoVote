import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { packageSampleAssets, sampleAssetFiles } from "../../scripts/package-sample-assets";
import { SAMPLE_ASSETS } from "../../sql/demo-assets";

/** Smallest thing the check accepts as a WebP: the RIFF/WEBP signature. */
const WEBP = Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ", "latin1");

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "sample-assets-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const assets = {
  one: { objectKey: "images/one.webp", contentType: "image/webp" },
  two: { objectKey: "images/two.webp", contentType: "image/webp" },
};

function dataWith(files: Record<string, Buffer>): string {
  const dir = tempDir();
  mkdirSync(join(dir, "images"), { recursive: true });
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dir, "images", name), bytes);
  return dir;
}

describe("the bundled sample images", () => {
  // The safety net for the whole delivery path: every image the app asks for
  // exists in data/images and is really a WebP, or the release would ship
  // workspaces with broken sample photos.
  it("includes every image SAMPLE_ASSETS asks for", () => {
    const { files, problems } = sampleAssetFiles();
    expect(problems).toEqual([]);
    expect(files).toHaveLength(Object.keys(SAMPLE_ASSETS).length);
  });
});

describe("sampleAssetFiles", () => {
  it("accepts files that are present and are WebP", () => {
    const dir = dataWith({ "one.webp": WEBP, "two.webp": WEBP });
    const { files, problems } = sampleAssetFiles(dir, assets);
    expect(problems).toEqual([]);
    expect(files.map((file) => file.objectKey)).toEqual(["images/one.webp", "images/two.webp"]);
  });

  it("reports a missing file", () => {
    const dir = dataWith({ "one.webp": WEBP });
    expect(sampleAssetFiles(dir, assets).problems).toEqual([expect.stringContaining("images/two.webp: missing")]);
  });

  it("reports an empty file and a file that is not WebP", () => {
    const dir = dataWith({ "one.webp": Buffer.alloc(0), "two.webp": Buffer.from("\u0089PNG not a webp") });
    const { problems } = sampleAssetFiles(dir, assets);
    expect(problems).toEqual([expect.stringContaining("images/one.webp: empty"), expect.stringContaining("images/two.webp: not a valid image/webp")]);
  });

  it("refuses a key that would leave the archive", () => {
    const dir = dataWith({});
    for (const objectKey of ["../escape.webp", "/abs.webp", "images/../../x.webp", "images//x.webp"]) {
      const { problems } = sampleAssetFiles(dir, { bad: { objectKey, contentType: "image/webp" } });
      expect(problems, objectKey).toEqual([expect.stringContaining("not a safe object key")]);
    }
  });
});

describe("packageSampleAssets", () => {
  it("copies each image to its object key inside the build directory", () => {
    const dir = dataWith({ "one.webp": WEBP, "two.webp": WEBP });
    const out = tempDir();
    const { copied, problems } = packageSampleAssets(out, dir, assets);
    expect(problems).toEqual([]);
    expect(copied).toEqual(["images/one.webp", "images/two.webp"]);
    expect(readFileSync(join(out, "images", "one.webp")).equals(WEBP)).toBe(true);
  });

  it("copies nothing at all when any image has a problem", () => {
    const dir = dataWith({ "one.webp": WEBP });
    const out = tempDir();
    const { copied, problems } = packageSampleAssets(out, dir, assets);
    expect(copied).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(() => readFileSync(join(out, "images", "one.webp"))).toThrow();
  });
});
