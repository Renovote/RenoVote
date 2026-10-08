import { afterEach, describe, expect, it } from "vitest";
import { R2AssetStorage, bindR2Bucket } from "../../server/storage/r2-asset-storage";
import { assetToResponse } from "../../server/http/lib/stream";

function bytesStream(bytes: Uint8Array): ReadableStream {
  return new Response(bytes).body as ReadableStream;
}

function fakeBucket(data: Uint8Array) {
  const calls: Array<{ key: string; options?: unknown }> = [];
  bindR2Bucket({
    async head() {
      return { size: data.length, httpMetadata: { contentType: "video/mp4" } } as never;
    },
    async get(key: string, options?: { range?: { offset?: number; length?: number } }) {
      calls.push({ key, options });
      const range = options?.range;
      const slice = range ? data.slice(range.offset, (range.offset ?? 0) + (range.length ?? data.length)) : data;
      return { size: data.length, etag: "abc", body: bytesStream(slice), httpMetadata: { contentType: "video/mp4" } } as never;
    },
  } as never);
  return calls;
}

describe("R2AssetStorage reads", () => {
  afterEach(() => bindR2Bucket(undefined as never));

  it("serves a full object as a web stream with its ETag", async () => {
    fakeBucket(new Uint8Array([1, 2, 3, 4]));
    const asset = await new R2AssetStorage().read("a/b.mp4");
    const response = assetToResponse(asset!);
    expect(response.status).toBe(200);
    expect(response.headers.get("etag")).toBe('"abc"');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it("asks R2 for just the requested range instead of slicing a full read", async () => {
    const calls = fakeBucket(new Uint8Array([10, 11, 12, 13, 14, 15]));
    const asset = await new R2AssetStorage().read("a/b.mp4", "bytes=2-4");
    const response = assetToResponse(asset!, "bytes=2-4");
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 2-4/6");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([12, 13, 14]));
    expect(calls).toEqual([{ key: "a/b.mp4", options: { range: { offset: 2, length: 3 } } }]);
  });

  it("still exposes a Node Readable body for callers that buffer (rollback snapshots)", async () => {
    fakeBucket(new Uint8Array([7, 8, 9]));
    const asset = await new R2AssetStorage().read("a/b.mp4");
    const chunks: Buffer[] = [];
    for await (const chunk of asset!.body) chunks.push(Buffer.from(chunk));
    expect([...Buffer.concat(chunks)]).toEqual([7, 8, 9]);
  });
});
