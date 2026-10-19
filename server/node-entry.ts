import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import fs from "node:fs";
import path from "node:path";
import { createApp } from "./http/app";
import { decorateIndexHtml } from "./http/routes/seo";
import { bootstrapDatabase } from "./sql-bootstrap";
import { log } from "./log";
import { getEntitlements } from "./entitlements";
import { sweepAffiliateLookups } from "./services/affiliate-links";
import { sweepDecisions } from "./services/decision-scheduler";
import { sweepOrphanedAssetsIfDue } from "./services/asset-sweep";

// Node/Bun entrypoint for the Hono-based server (the eventual replacement
// for server/index.ts once every route group in server/routes.ts has been
// ported — see server/http/routes/*.ts and the migration plan). Not wired
// into package.json's dev/start scripts yet: server/index.ts (Express) stays
// the default until the port is complete, so this can be exercised and
// tested independently without disrupting the running app.
//
// Dev-mode Vite integration (HMR) is intentionally not implemented here yet
// — it's a cutover-phase decision (see the migration plan), not something to
// bolt on mid-port. This entrypoint currently only serves the production
// build output.

const TRUTHY_VALUES = new Set(["1", "true", "yes", "on"]);
const envTestMode = TRUTHY_VALUES.has((process.env.TEST_MODE ?? "").toLowerCase());

// Last-resort catches. A rejected promise nobody awaited is logged (one JSON line,
// like request errors) and the process carries on; an uncaught exception leaves
// the process in an unknown state, so in production it logs and exits non-zero
// for the orchestrator to restart a clean instance. (Development keeps running
// so a typo doesn't take the whole dev server down.)
function logProcessError(event: string, error: unknown): void {
  console.error(
    JSON.stringify({
      level: "error",
      event,
      error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { message: String(error) },
    }),
  );
}
process.on("unhandledRejection", (reason) => logProcessError("unhandled_rejection", reason));
process.on("uncaughtException", (error) => {
  logProcessError("uncaught_exception", error);
  if (process.env.NODE_ENV === "production") process.exit(1);
});

async function main() {
  if (envTestMode) {
    log("TEST_MODE enabled: skipping database bootstrap");
  } else {
    await bootstrapDatabase();
  }

  const distPath = path.resolve(import.meta.dirname, "public");
  const hasClientBuild = fs.existsSync(distPath);

  const app = createApp({
    // Registered ahead of the user-upload /assets/* API route (see
    // createApp's staticAssets option) — without that ordering, the API
    // route always wins since it never falls through, and the client's own
    // bundle (e.g. /assets/index-XXXX.js) 404s despite being right there on
    // disk. serveStatic calls next() on a miss, so real upload keys still
    // reach the API route correctly.
    staticAssets: hasClientBuild ? serveStatic({ root: path.relative(process.cwd(), distPath) }) : undefined,
  });

  if (hasClientBuild) {
    app.get("*", async (c) => {
      const indexPath = path.join(distPath, "index.html");
      return c.html(await decorateIndexHtml(c, fs.readFileSync(indexPath, "utf-8")));
    });
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, () => {
    log(`serving on http://localhost:${port}`);
  });

  // Close decision rounds whose deadline has passed and send voter reminders.
  // Cheap when nothing is due, and safe if several processes run it at once.
  setInterval(() => {
    sweepDecisions().catch((error) => logProcessError("decision_sweep_failed", error));
    // Once a day, remove uploads nothing owns or uses any more.
    sweepOrphanedAssetsIfDue().catch((error) => logProcessError("asset_sweep_failed", error));
  }, 60_000).unref();

  // Free-plan product links: keep asking RenoVote's main site about anything that
  // is due, whether or not anyone is viewing the showcase (see
  // services/affiliate-links.ts). Cheap when nothing is due.
  if (getEntitlements().affiliateControl === "renovote") {
    setInterval(() => {
      sweepAffiliateLookups().catch((error) => logProcessError("affiliate_sweep_failed", error));
    }, 60_000).unref();
  }
}

main();
