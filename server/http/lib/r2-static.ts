import type { MiddlewareHandler } from "hono";
import { getBoundR2Bucket } from "../../storage/r2-asset-storage";

// Serves the built client bundle (index.html, /assets/<hash>.js|css) on
// Cloudflare Workers, out of the same R2 bucket used for user uploads
// (server/storage/r2-asset-storage.ts) but under keys that match the
// provisioning control plane's upload convention exactly: it fetches
// dist/public/index.html and dist/public/assets/* from the GitHub release
// (see .github/workflows/release-worker.yml) and uploads them with their
// relative path as the R2 key, so "/assets/index-XXXX.js" maps to R2 key
// "assets/index-XXXX.js" and "/" maps to key "index.html".
//
// There is no local-disk equivalent of this on Workers, unlike
// server/node-entry.ts's serveStatic(dist/public) — this middleware is that
// runtime's answer to the same need. Registered at /assets/* in
// server/http/app.ts (see createApp's staticAssets option), ahead of the
// user-upload API route at the same prefix; falls through via next() on a
// miss so real upload keys still resolve there.

// Objects uploaded without a content type come back as application/octet-stream,
// and with X-Content-Type-Options: nosniff browsers then refuse to render an SVG
// in an <img> or run a script. Fall back to the type the extension implies.
const CONTENT_TYPES: Record<string, string> = {
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", ico: "image/x-icon",
  js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json", map: "application/json", html: "text/html; charset=utf-8", txt: "text/plain; charset=utf-8",
  wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm",
  woff: "font/woff", woff2: "font/woff2",
};

export function contentTypeFor(key: string, stored?: string): string {
  if (stored && stored !== "application/octet-stream") return stored;
  const extension = key.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPES[extension] ?? stored ?? "application/octet-stream";
}

async function respondFromR2(key: string): Promise<Response | null> {
  const bucket = getBoundR2Bucket();
  if (!bucket) return null;
  const object = await bucket.get(key);
  if (!object) return null;
  const headers = new Headers();
  headers.set("Content-Type", contentTypeFor(key, object.httpMetadata?.contentType));
  // Hashed bundle files never change; the unhashed ones (logo, sounds) can.
  headers.set("Cache-Control", key.startsWith("assets/") ? "public, max-age=31536000, immutable" : "public, max-age=3600");
  // User uploads are same-origin; keep an uploaded HTML/SVG file from running script.
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
  return new Response(object.body, { headers });
}

// The Vite bundle is flat (assets/<hash>.js|css); user uploads live one level
// deeper (assets/<folder>/<uuid>-name) and are served by the upload route. Asking
// R2 for the bundle key first would just cost a guaranteed miss on every image.
function isUploadKey(key: string): boolean {
  return key.startsWith("assets/") && key.indexOf("/", "assets/".length) !== -1;
}

export const serveStaticFromR2: MiddlewareHandler = async (c, next) => {
  const key = c.req.path.replace(/^\/+/, "");
  const response = key && !isUploadKey(key) ? await respondFromR2(key) : null;
  if (!response) {
    await next();
    return;
  }
  return response;
};

// SPA fallback for anything not matched by an API route or the middleware
// above (client-side routes like /dashboard, /projects/:id, and "/" itself).
// Registered last, directly on the app returned by createApp() — see
// server/worker-entry.ts — the same position server/node-entry.ts registers
// its own index.html fallback in.
// `decorate`, when given, gets the built HTML and returns the HTML to send (the
// demo puts each page's own title and tags in; see routes/seo.ts).
export async function serveIndexHtmlFromR2(decorate?: (html: string) => Promise<string>): Promise<Response> {
  const bucket = getBoundR2Bucket();
  if (!bucket) {
    return new Response("Not found", { status: 404 });
  }
  const object = await bucket.get("index.html");
  if (!object) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(decorate ? await decorate(await new Response(object.body).text()) : object.body, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
