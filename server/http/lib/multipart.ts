import type { Context } from "hono";

// Bridges Hono's multipart parsing to the plain-object shape
// server/services/assets.ts's storeUploadedAsset already expects (it only
// ever reads .buffer/.originalname/.mimetype/.size — it doesn't need multer
// or Express, so this is the only adapter required to reuse it unchanged).
export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export async function toUploadedFile(value: unknown): Promise<UploadedFile | null> {
  if (!(value instanceof File)) {
    return null;
  }
  const buffer = Buffer.from(await value.arrayBuffer());
  return {
    buffer,
    originalname: value.name,
    mimetype: value.type || "application/octet-stream",
    size: buffer.byteLength,
  };
}

/** Hono equivalent of multer's upload.single(fieldName) -> req.file. */
export async function readFormFile(c: Context, fieldName: string): Promise<UploadedFile | null> {
  const body = await c.req.parseBody();
  return toUploadedFile(body[fieldName]);
}

/** Hono equivalent of multer's upload.array(fieldName, max) -> req.files. */
export async function readFormFiles(c: Context, fieldName: string): Promise<UploadedFile[]> {
  const body = await c.req.parseBody({ all: true });
  const raw = body[fieldName];
  const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  const files = await Promise.all(values.map(toUploadedFile));
  return files.filter((file): file is UploadedFile => file !== null);
}
