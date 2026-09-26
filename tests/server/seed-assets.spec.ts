import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { assetStorage } from "../../server/storage/index";
import { runtimeConfig } from "../../server/config/runtime";
import { seedSampleAssets } from "../../sql/seed-assets";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("../../server/storage/index", () => ({ assetStorage: { exists: vi.fn(), put: vi.fn() } }));
vi.mock("../../server/config/runtime", () => ({
  runtimeConfig: { assets: { provider: "local" }, sampleAssetsBaseUrl: "https://shared-assets.test" },
}));
vi.mock("../../sql/demo-assets", () => ({ SAMPLE_ASSETS: {
  missing: { objectKey: "missing.png", contentType: "image/png" },
  available: { objectKey: "available.png", contentType: "image/png" },
} }));

describe("demo asset seeding", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(assetStorage.exists).mockResolvedValue(false);
    (runtimeConfig as { assets: { provider: string } }).assets.provider = "local";
  });

  it("continues uploading available images after a missing file", async () => {
    vi.mocked(readFile).mockRejectedValueOnce(Object.assign(new Error("Missing"), { code: "ENOENT" }))
      .mockResolvedValueOnce(Buffer.from("image"));
    await seedSampleAssets({ force: true });
    expect(readFile).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/data\/missing\.png$/));
    expect(assetStorage.put).toHaveBeenCalledTimes(1);
    expect(assetStorage.put).toHaveBeenCalledWith({ key: "available.png", body: Buffer.from("image"), contentType: "image/png" });
  });

  it("keeps existing stored images without requiring their source files", async () => {
    vi.mocked(assetStorage.exists).mockResolvedValue(true);
    await seedSampleAssets();
    expect(readFile).not.toHaveBeenCalled();
    expect(assetStorage.put).not.toHaveBeenCalled();
  });

  it("reports file access errors instead of treating them as missing images", async () => {
    const error = Object.assign(new Error("Permission denied"), { code: "EACCES" });
    vi.mocked(readFile).mockRejectedValue(error);
    await expect(seedSampleAssets()).rejects.toBe(error);
  });

  describe("on a commercial (r2/s3) tenant", () => {
    beforeEach(() => {
      (runtimeConfig as { assets: { provider: string } }).assets.provider = "r2";
    });

    it("fetches from the shared bucket instead of local disk", async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response(new Blob([new Uint8Array([1, 2, 3])])));
      vi.stubGlobal("fetch", fetchMock);
      try {
        await seedSampleAssets({ force: true });
        expect(readFile).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledWith("https://shared-assets.test/missing.png");
        expect(fetchMock).toHaveBeenCalledWith("https://shared-assets.test/available.png");
        expect(assetStorage.put).toHaveBeenCalledTimes(1);
        expect(assetStorage.put).toHaveBeenCalledWith({
          key: "available.png",
          body: Buffer.from([1, 2, 3]),
          contentType: "image/png",
        });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("surfaces a non-404 fetch failure instead of treating it as a missing image", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
      try {
        await expect(seedSampleAssets()).rejects.toThrow(/500/);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
