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

let bootstrapped = false;

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    bindD1Database(env.DB);
    bindR2Bucket(env.ASSETS_BUCKET);

    if (!bootstrapped) {
      bootstrapped = true;
      await bootstrapDatabase();
    }

    return app.fetch(request, env, ctx);
  },

  // Runs on a Cloudflare cron trigger (e.g. `crons = ["*/5 * * * *"]` in
  // wrangler.toml; without one this never fires and retries only happen when a
  // visitor loads a showcase). Asks RenoVote's main site about free-plan product
  // links that are due, whether or not anyone is viewing them.
  async scheduled(_event: unknown, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    bindD1Database(env.DB);
    if (!bootstrapped) {
      bootstrapped = true;
      await bootstrapDatabase();
    }
    if (getEntitlements().affiliateControl === "renovote") {
      ctx.waitUntil(sweepAffiliateLookups());
    }
  },
};
