import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_ASSETS } from "../../sql/demo-assets";
import { DEMO_IDEA_PHOTO_PLAN, DEMO_TASK_PHOTO_PLAN } from "../../sql/demo-photo-plan";

describe("demo task photo plan", () => {
  it("gives every ready task a unique, complete before/after pair", () => {
    const readyPairs = DEMO_TASK_PHOTO_PLAN.filter((entry) => entry.ready);
    const assetKeys = readyPairs.flatMap((entry) => [entry.before?.assetKey, entry.after?.assetKey]);

    expect(readyPairs).toHaveLength(6);
    expect(assetKeys.every(Boolean)).toBe(true);
    expect(new Set(assetKeys).size).toBe(assetKeys.length);
    for (const key of assetKeys) {
      const asset = SAMPLE_ASSETS[key!];
      expect(existsSync(path.resolve("sql", asset.relativePath))).toBe(true);
    }
  });

  it("does not alias task, idea, or bundled asset sources", () => {
    const plannedKeys = [
      ...DEMO_TASK_PHOTO_PLAN.flatMap((entry) => [entry.before?.assetKey, entry.after?.assetKey]),
      ...DEMO_IDEA_PHOTO_PLAN.map((entry) => entry.assetKey),
    ].filter((key): key is keyof typeof SAMPLE_ASSETS => Boolean(key));
    const assets = Object.values(SAMPLE_ASSETS);

    expect(new Set(plannedKeys).size).toBe(plannedKeys.length);
    expect(new Set(assets.map((asset) => asset.objectKey)).size).toBe(assets.length);
    expect(new Set(assets.map((asset) => asset.relativePath)).size).toBe(assets.length);
  });
});
