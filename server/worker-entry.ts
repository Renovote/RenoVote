import type { ExecutionContext } from "hono";
import { createApp } from "./http/app";
import { bindD1Database } from "./db";
import { bindR2Bucket } from "./storage/index";
import { bootstrapDatabase } from "./sql-bootstrap";
import { serveIndexHtmlFromR2, serveStaticFromR2 } from "./http/lib/r2-static";
import { getEntitlements } from "./entitlements";
import { decorateIndexHtml } from "./http/routes/seo";
import { sweepAffiliateLookups } from "./services/affiliate-links";
import { sweepDecisions } from "./services/decision-scheduler";
import { sweepOrphanedAssetsIfDue } from "./services/asset-sweep";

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
app.get("*", (c) => serveIndexHtmlFromR2((html) => decorateIndexHtml(c, html)));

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

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    bindD1Database(env.DB);
    bindR2Bucket(env.ASSETS_BUCKET);

    await ensureBootstrapped();

    return app.fetch(request, env, ctx);
  },

  // Runs on a Cloudflare cron trigger (e.g. `crons = ["*/5 * * * *"]` in
  // wrangler.toml; without one this never fires and retries only happen when a
  // visitor loads a showcase). Asks RenoVote's main site about free-plan product
  // links that are due, whether or not anyone is viewing them.
  async scheduled(_event: unknown, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    bindD1Database(env.DB);
    await ensureBootstrapped();
    // Decision deadlines and reminders run on every tick, whatever the plan.
    ctx.waitUntil(sweepDecisions());
    // Once a day, remove uploads nothing owns or uses any more.
    ctx.waitUntil(sweepOrphanedAssetsIfDue().catch((error) => console.error("Asset sweep failed:", error)));
    if (getEntitlements().affiliateControl === "renovote") {
      ctx.waitUntil(sweepAffiliateLookups());
    }
  },
};
