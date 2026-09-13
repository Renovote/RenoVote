import crypto from "node:crypto";
import type { Express } from "express";
import { assetStorage } from "../storage/index";

function sanitizeFilename(filename: string): string {
  return filename.toLowerCase().replace(/[^a-z0-9.\-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "asset";
}

export async function storeUploadedAsset(folder: string, file: Express.Multer.File): Promise<{ key: string; url: string }> {
  const key = `${folder}/${crypto.randomUUID()}-${sanitizeFilename(file.originalname)}`;
  await assetStorage.put({ key, body: file.buffer, contentType: file.mimetype });
  return { key, url: `/assets/${key}` };
}

export async function readAsset(key: string) {
  return assetStorage.read(key);
}
