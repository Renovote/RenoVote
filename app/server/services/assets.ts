import crypto from "node:crypto";
import type { Express } from "express";
import { assetMetadata } from "@shared/drizzle-schema";
import { db } from "../db";
import { assetStorage } from "../storage/index";

function sanitizeFilename(filename: string): string {
  return filename.toLowerCase().replace(/[^a-z0-9.\-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "asset";
}

export interface AssetOwnership {
  addressId?: string | null;
  projectId?: string | null;
  uploadedBy?: string | null;
}

export async function storeUploadedAsset(
  folder: string,
  file: Express.Multer.File,
  ownership: AssetOwnership = {},
): Promise<{ key: string; url: string }> {
  const key = `${folder}/${crypto.randomUUID()}-${sanitizeFilename(file.originalname)}`;
  await assetStorage.put({ key, body: file.buffer, contentType: file.mimetype });
  try {
    await db.insert(assetMetadata).values({
      ...ownership,
      originalFilename: file.originalname,
      storageKey: key,
      mimeType: file.mimetype || null,
      size: file.size,
      assetType: folder,
    });
  } catch (error) {
    await assetStorage.delete(key).catch(() => undefined);
    throw error;
  }
  return { key, url: `/assets/${key}` };
}

export async function readAsset(key: string) {
  return assetStorage.read(key);
}
