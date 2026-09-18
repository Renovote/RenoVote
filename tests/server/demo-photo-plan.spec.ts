import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_ASSETS } from "../../sql/demo-assets";
import { DEMO_IDEA_PHOTO_PLAN, DEMO_PROJECT_START_PHOTO, DEMO_TASK_PHOTO_PLAN } from "../../sql/demo-photo-plan";

describe("demo task photo plan", () => {
  it("has one starting photo followed by a unique result for each task", () => {
    const assetKeys = [DEMO_PROJECT_START_PHOTO.assetKey, ...DEMO_TASK_PHOTO_PLAN.map((entry) => entry.photo.assetKey)];

    expect(DEMO_TASK_PHOTO_PLAN).toHaveLength(4);
    expect(assetKeys).toHaveLength(5);
    expect(assetKeys.every(Boolean)).toBe(true);
    expect(new Set(assetKeys).size).toBe(assetKeys.length);
    for (const key of assetKeys) {
      const asset = SAMPLE_ASSETS[key!];
      expect(existsSync(path.resolve("data", asset.objectKey))).toBe(true);
    }
  });

  it("does not alias task, idea, or bundled asset sources", () => {
    const plannedKeys = [
      DEMO_PROJECT_START_PHOTO.assetKey,
      ...DEMO_TASK_PHOTO_PLAN.map((entry) => entry.photo.assetKey),
      ...DEMO_IDEA_PHOTO_PLAN.map((entry) => entry.assetKey),
    ].filter((key): key is keyof typeof SAMPLE_ASSETS => Boolean(key));
    const assets = Object.values(SAMPLE_ASSETS);

    expect(new Set(plannedKeys).size).toBe(plannedKeys.length);
    expect(new Set(assets.map((asset) => asset.objectKey)).size).toBe(assets.length);
  });
});
