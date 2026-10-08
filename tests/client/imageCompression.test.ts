import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/queryClient", () => ({ queryClient: { getQueryData: () => state.user } }));

import { compressImageFile, MAX_IMAGE_EDGE, prepareImageForUpload, scaledSize } from "@/lib/imageCompression";

const photo = (type = "image/jpeg", size = 4000, name = "kitchen.jpg") => new File([new Uint8Array(size)], name, { type });

function stubBrowser(result: { type: string; size: number } | null, bitmap = { width: 4000, height: 3000 }) {
  const draw = vi.fn();
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: draw }), toBlob: (cb: (b: Blob | null) => void) => cb(result ? new Blob([new Uint8Array(result.size)], { type: result.type }) : null) };
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ ...bitmap, close: vi.fn() })));
  vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
  return { canvas, draw };
}

beforeEach(() => { state.user = { imageCompression: true }; });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("scaledSize", () => {
  it("keeps images within the limit and scales larger ones by their longest edge", () => {
    expect(scaledSize(1080, 1080)).toEqual({ width: 1080, height: 1080 });
    expect(scaledSize(5120, 2560)).toEqual({ width: MAX_IMAGE_EDGE, height: 1280 });
    expect(scaledSize(2000, 6400)).toEqual({ width: 800, height: MAX_IMAGE_EDGE });
  });
});

describe("compressImageFile", () => {
  it("converts a JPEG to a smaller WebP, scaled down, with a .webp name", async () => {
    const { canvas } = stubBrowser({ type: "image/webp", size: 500 });
    const result = await compressImageFile(photo());
    expect(result.type).toBe("image/webp");
    expect(result.name).toBe("kitchen.webp");
    expect(result.size).toBe(500);
    expect([canvas.width, canvas.height]).toEqual([2560, 1920]);
  });

  it("keeps the original when the result is not smaller", async () => {
    stubBrowser({ type: "image/webp", size: 9000 });
    const original = photo();
    expect(await compressImageFile(original)).toBe(original);
  });

  it("keeps the original when the browser cannot encode WebP (falls back to PNG)", async () => {
    stubBrowser({ type: "image/png", size: 100 });
    const original = photo();
    expect(await compressImageFile(original)).toBe(original);
  });

  it("keeps the original when decoding or encoding fails, instead of blocking the upload", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new Error("corrupt"); }));
    const original = photo();
    expect(await compressImageFile(original)).toBe(original);
  });

  it("leaves GIFs, SVGs, WebP and videos alone", async () => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    for (const type of ["image/gif", "image/svg+xml", "image/webp", "video/mp4"]) {
      const file = photo(type);
      expect(await compressImageFile(file)).toBe(file);
    }
    expect(decode).not.toHaveBeenCalled();
  });
});

describe("prepareImageForUpload", () => {
  it("converts only when the signed-in person has compression on", async () => {
    stubBrowser({ type: "image/webp", size: 500 });
    expect((await prepareImageForUpload(photo())).type).toBe("image/webp");

    state.user = { imageCompression: false };
    const original = photo();
    expect(await prepareImageForUpload(original)).toBe(original);

    state.user = null;
    expect(await prepareImageForUpload(original)).toBe(original);
  });
});
