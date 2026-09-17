import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { assetStorage } from "../../server/storage/index";
import { seedSampleAssets } from "../../sql/seed-assets";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("../../server/storage/index", () => ({ assetStorage: { exists: vi.fn(), put: vi.fn() } }));
vi.mock("../../sql/demo-assets", () => ({ SAMPLE_ASSETS: {
  missing: { objectKey: "missing.png", contentType: "image/png" },
  available: { objectKey: "available.png", contentType: "image/png" },
} }));

describe("demo asset seeding", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(assetStorage.exists).mockResolvedValue(false);
  });

  it("continues uploading available images after a missing file", async () => {
    vi.mocked(readFile).mockRejectedValueOnce(Object.assign(new Error("Missing"), { code: "ENOENT" }))
      .mockResolvedValueOnce(Buffer.from("image"));
    await seedSampleAssets({ force: true });
    expect(readFile).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/data\/assets\/missing\.png$/));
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
});
