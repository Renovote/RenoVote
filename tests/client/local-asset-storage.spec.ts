import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { describe, expect, test } from "vitest";
import { LocalAssetStorage } from "../../server/storage/local-asset-storage";

async function readBody(body: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

describe("LocalAssetStorage", () => {
  test("stores, streams, checks, and deletes an asset without escaping its root", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "renovote-assets-"));
    const storage = new LocalAssetStorage(root);
    try {
      await storage.put({ key: "floorplans/example.png", body: Buffer.from("fixture"), contentType: "image/png" });
      expect(await storage.exists("floorplans/example.png")).toBe(true);
      const stored = await storage.read("floorplans/example.png");
      expect(stored?.contentType).toBe("image/png");
      expect(await readBody(stored!.body)).toBe("fixture");
      await storage.delete("floorplans/example.png");
      expect(await storage.read("floorplans/example.png")).toBeNull();
      await expect(storage.put({ key: "../outside", body: Buffer.from("no") })).rejects.toThrow("Invalid asset key");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
