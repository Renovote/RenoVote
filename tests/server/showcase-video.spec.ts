import { describe, it, expect } from "vitest";
import { Readable } from "node:stream";
import { showcaseVideoSchema, normalizeVideoUrl } from "../../contracts/showcase-video";
import { projectPublicProject } from "../../server/services/public-projection";
import { ENTITLEMENT_LIMITS, UNLIMITED_ENTITLEMENTS } from "../../contracts/entitlements";
import { assetToResponse } from "../../server/http/lib/stream";

const video = showcaseVideoSchema.parse({ url: "https://youtu.be/dQw4w9WgXcQ" });
describe("showcase videos", () => {
  it("normalizes provider URLs and rejects arbitrary embeds and asset paths", () => {
    expect(video.url).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(normalizeVideoUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(video.url);
    expect(normalizeVideoUrl("https://player.vimeo.com/video/123?h=abcd")).toBe("https://vimeo.com/123/abcd");
    expect(normalizeVideoUrl("https://cdn.example.com/movie.mp4")).toBe("https://cdn.example.com/movie.mp4");
    for (const url of ["javascript:alert(1)", "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ", "/assets/private.mp4", "/assets/showcase-videos/../private.mp4", "https://user@youtube.com/watch?v=dQw4w9WgXcQ"]) expect(normalizeVideoUrl(url)).toBeNull();
    expect(showcaseVideoSchema.safeParse({ ...video, autoplay: true, muted: false }).success).toBe(false);
  });
  it("only projects paid videos for published, visible content", () => {
    const project = { id: "p", isPublic: true, showcaseCopy: { videos: { "section:hero": video, "card:visible": video, "card:hidden": video } } };
    const snapshot = { ideas: [{ id: "visible", isPublic: true }, { id: "hidden", isPublic: false }] };
    for (const features of [ENTITLEMENT_LIMITS.plus, ENTITLEMENT_LIMITS.pro, UNLIMITED_ENTITLEMENTS]) expect(projectPublicProject(project, {}, snapshot, features)?.showcaseCopy.videos).toEqual({ "section:hero": video, "card:visible": video });
    expect(projectPublicProject(project, {}, snapshot, ENTITLEMENT_LIMITS.free)?.showcaseCopy.videos).toBeUndefined();
    expect(projectPublicProject(project, {}, undefined, ENTITLEMENT_LIMITS.plus)?.showcaseCopy.videos).toBeUndefined();
    expect(projectPublicProject(project, { showIdeasPublic: false }, snapshot, ENTITLEMENT_LIMITS.plus)?.showcaseCopy.videos).toEqual({ "section:hero": video });
  });
});

describe("video byte ranges", () => {
  const asset = () => ({ body: Readable.from([Buffer.from("012"), Buffer.from("3456"), Buffer.from("789")]), contentLength: 10, contentType: "video/mp4" });
  it.each([["bytes=2-6", "23456"], ["bytes=7-", "789"], ["bytes=-3", "789"], ["bytes=0-100", "0123456789"]])("streams %s", async (range, expected) => {
    const response = assetToResponse(asset(), range);
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Length")).toBe(String(expected.length));
    expect(await response.text()).toBe(expected);
  });
  it.each(["bytes=12-", "bytes=-0", "bytes=8-2", "bytes=0-1,3-4", "nope"])("rejects invalid range %s", range => {
    const response = assetToResponse(asset(), range);
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */10");
  });
  it("preserves native adapter range responses", async () => {
    const response = assetToResponse({ body: Readable.from([Buffer.from("123")]), contentLength: 3, contentRange: "bytes 1-3/10" }, "bytes=1-3");
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 1-3/10");
    expect(await response.text()).toBe("123");
  });
});
