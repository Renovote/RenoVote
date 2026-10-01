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

async function respondFromR2(key: string): Promise<Response | null> {
  const bucket = getBoundR2Bucket();
  if (!bucket) return null;
  const object = await bucket.get(key);
  if (!object) return null;
  const headers = new Headers();
  headers.set("Content-Type", object.httpMetadata?.contentType ?? "application/octet-stream");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  // User uploads are same-origin; keep an uploaded HTML/SVG file from running script.
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
  return new Response(object.body, { headers });
}

export const serveStaticFromR2: MiddlewareHandler = async (c, next) => {
  const key = c.req.path.replace(/^\/+/, "");
  const response = key ? await respondFromR2(key) : null;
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
export async function serveIndexHtmlFromR2(): Promise<Response> {
  const bucket = getBoundR2Bucket();
  if (!bucket) {
    return new Response("Not found", { status: 404 });
  }
  const object = await bucket.get("index.html");
  if (!object) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(object.body, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
