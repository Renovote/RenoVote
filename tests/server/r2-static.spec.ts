import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { contentTypeFor, serveStaticFromR2 } from "../../server/http/lib/r2-static";
import { bindR2Bucket } from "../../server/storage/r2-asset-storage";

describe("contentTypeFor", () => {
  it("keeps a real stored type", () => {
    expect(contentTypeFor("brand/mark.svg", "image/svg+xml")).toBe("image/svg+xml");
    expect(contentTypeFor("assets/app.js", "text/javascript; charset=utf-8")).toBe("text/javascript; charset=utf-8");
  });

  it("falls back to the extension when the object has no type or a generic one", () => {
    expect(contentTypeFor("brand/mark.svg", undefined)).toBe("image/svg+xml");
    expect(contentTypeFor("brand/mark.SVG", "application/octet-stream")).toBe("image/svg+xml");
    expect(contentTypeFor("assets/app-1a2b.js", undefined)).toMatch(/^text\/javascript/);
    expect(contentTypeFor("assets/app.css", undefined)).toMatch(/^text\/css/);
    expect(contentTypeFor("audio/paper.wav", undefined)).toBe("audio/wav");
    expect(contentTypeFor("assets/font.woff2", undefined)).toBe("font/woff2");
  });

  it("leaves unknown types alone", () => {
    expect(contentTypeFor("data/blob.xyz", undefined)).toBe("application/octet-stream");
  });
});

describe("serving the client bundle from R2", () => {
  afterEach(() => {
    bindR2Bucket(undefined as never);
  });

  function appWith(objects: Record<string, { contentType?: string; body: string }>) {
    bindR2Bucket({
      async get(key: string) {
        const object = objects[key];
        return object ? ({ body: object.body, httpMetadata: { contentType: object.contentType } } as never) : null;
      },
    } as never);
    const app = new Hono();
    app.use("*", serveStaticFromR2);
    app.get("*", (c) => c.text("fallthrough", 404));
    return app;
  }

  it("renders an SVG that was uploaded with no content type", async () => {
    const app = appWith({ "brand/mark.svg": { body: "<svg/>" } });
    const response = await app.request("/brand/mark.svg");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
  });

  it("caches hashed bundle files for good but unhashed files only briefly", async () => {
    const app = appWith({
      "assets/index-AbC123.js": { contentType: "text/javascript", body: "1" },
      "brand/email-logo.png": { contentType: "image/png", body: "2" },
    });
    expect((await app.request("/assets/index-AbC123.js")).headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect((await app.request("/brand/email-logo.png")).headers.get("cache-control")).toBe("public, max-age=3600");
  });

  it("falls through when the object isn't there", async () => {
    const app = appWith({});
    expect((await app.request("/brand/missing.svg")).status).toBe(404);
  });
});

describe("serving uploads", () => {
  afterEach(() => {
    bindR2Bucket(undefined as never);
  });

  it("does not look up user upload keys in R2 before the upload route", async () => {
    const asked: string[] = [];
    bindR2Bucket({ async get(key: string) { asked.push(key); return null; } } as never);
    const app = new Hono();
    app.use("*", serveStaticFromR2);
    app.get("*", (c) => c.text("upload route", 200));
    expect(await (await app.request("/assets/tasks/1234-photo.jpg")).text()).toBe("upload route");
    await app.request("/assets/index-AbC123.js");
    expect(asked).toEqual(["assets/index-AbC123.js"]);
  });
});
