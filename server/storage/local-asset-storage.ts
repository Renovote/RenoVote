import { createReadStream } from "node:fs";
import { access, mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseByteRange } from "./byte-range";
import type { AssetStorageAdapter, PutAssetInput, StoredAsset } from "./asset-storage";

function safePath(root: string, key: string): string {
  const normalized = key.replace(/^[/\\]+/, "");
  const resolved = path.resolve(root, normalized);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Invalid asset key.");
  }
  return resolved;
}

function contentTypeFor(key: string): string | undefined {
  const extension = path.extname(key).toLowerCase();
  return ({
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
    ".gif": "image/gif", ".svg": "image/svg+xml", ".pdf": "application/pdf",
    ".mp4": "video/mp4", ".webm": "video/webm",
  } as Record<string, string>)[extension];
}

export class LocalAssetStorage implements AssetStorageAdapter {
  constructor(private readonly root: string) {}

  async put({ key, body }: PutAssetInput): Promise<void> {
    const target = safePath(this.root, key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  }

  async read(key: string, rangeHeader?: string): Promise<StoredAsset | null> {
    const target = safePath(this.root, key);
    try {
      const details = await stat(target);
      if (!details.isFile()) return null;
      const range = rangeHeader ? parseByteRange(rangeHeader, details.size) : null;
      if (range) return { body: createReadStream(target, range), contentLength: range.end - range.start + 1, contentType: contentTypeFor(key), contentRange: `bytes ${range.start}-${range.end}/${details.size}` };
      return { body: createReadStream(target), contentLength: details.size, contentType: contentTypeFor(key) };
    } catch (error: any) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(safePath(this.root, key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(safePath(this.root, key));
      return true;
    } catch {
      return false;
    }
  }
}
