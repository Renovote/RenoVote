import type { ExecutionContext } from "hono";
import { createApp } from "./http/app";
import { bindD1Database } from "./db";
import { bindR2Bucket } from "./storage/index";
import { bootstrapDatabase } from "./sql-bootstrap";
import { serveIndexHtmlFromR2, serveStaticFromR2 } from "./http/lib/r2-static";
import { getEntitlements } from "./entitlements";
import { sweepAffiliateLookups } from "./services/affiliate-links";

// Cloudflare Workers entrypoint — the `main` a generated wrangler.toml should
// point at for the commercial Cloudflare-native runtime (see the
// "Cloudflare-native commercial runtime" section in README.md). Binding
// names (DB, ASSETS_BUCKET) are conventions, not requirements — whatever
// provisions this Worker's wrangler.toml just needs to pass the right
// binding through to bindD1Database/bindR2Bucket below.

export interface WorkerEnv {
  DB: D1Database;
  ASSETS_BUCKET: R2Bucket;
  [key: string]: unknown;
}

const app = createApp({ staticAssets: serveStaticFromR2 });

// SPA fallback: anything not matched by an API route or the client-bundle
// middleware above (client-side routes like /dashboard, and "/" itself) —
// same position server/node-entry.ts registers its own index.html fallback
// in, just reading from R2 instead of local disk.
app.get("*", () => serveIndexHtmlFromR2());

// One shared promise, not a boolean flag: requests that arrive while a cold
// isolate is still bootstrapping wait for it instead of racing ahead against a
// half-migrated schema, and a failed bootstrap is retried on the next request
// instead of being skipped forever.
let bootstrapping: Promise<void> | undefined;

function ensureBootstrapped(): Promise<void> {
  bootstrapping ??= bootstrapDatabase().catch((error) => {
    bootstrapping = undefined;
    throw error;
  });
  return bootstrapping;
}

// Public, immutable-by-key files (client bundle, brand/audio, uploaded images)
// are cached at the edge so a repeat view costs no Worker R2 read. Uploaded
// keys carry a UUID, so a replaced image is a new URL; the edge copy only gets
// a day (not the browser's year) so a deleted upload stops being served soon.
const EDGE_CACHED_PREFIXES = ["/assets/", "/brand/", "/audio/"];
const EDGE_CACHE_SECONDS = 86400;

// Workers' global `caches.default`; not in the minimal ambient types (see
// server/types/workers-globals.d.ts).
interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

function isEdgeCacheable(request: Request): boolean {
  if (request.method !== "GET" || request.headers.has("Range")) return false;
  const { pathname } = new URL(request.url);
  return EDGE_CACHED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    bindD1Database(env.DB);
    bindR2Bucket(env.ASSETS_BUCKET);

    const edgeCache = isEdgeCacheable(request) ? (globalThis as { caches?: { default?: EdgeCache } }).caches?.default : undefined;
    if (edgeCache) {
      const hit = await edgeCache.match(request);
      if (hit) return hit;
    }

    await ensureBootstrapped();

    const response = await app.fetch(request, env, ctx);
    if (edgeCache && response.status === 200) {
      const stored = new Response(response.clone().body, response);
      stored.headers.set("Cache-Control", `public, max-age=${EDGE_CACHE_SECONDS}`);
      ctx.waitUntil(edgeCache.put(request, stored));
    }
    return response;
  },

  // Runs on a Cloudflare cron trigger (e.g. `crons = ["*/5 * * * *"]` in
  // wrangler.toml; without one this never fires and retries only happen when a
  // visitor loads a showcase). Asks RenoVote's main site about free-plan product
  // links that are due, whether or not anyone is viewing them.
  async scheduled(_event: unknown, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    bindD1Database(env.DB);
    await ensureBootstrapped();
    if (getEntitlements().affiliateControl === "renovote") {
      ctx.waitUntil(sweepAffiliateLookups());
    }
  },
};
