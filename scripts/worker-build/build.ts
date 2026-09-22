import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Bundles server/worker-entry.ts into a single Cloudflare Workers script.
//
// platform: "node" (not "browser") so esbuild resolves both prefixed
// (node:events) and bare (events) core-module specifiers the same way
// Workers' nodejs_compat does — pg's CJS internals use the bare form, and
// getting this wrong either breaks the build or silently mis-bundles them.
// Real npm packages are NOT externalized: Workers gets nothing but what's in
// this file plus whatever nodejs_compat polyfills, so everything else must
// be inlined.
//
// The three aliases below replace Node-only DB/storage drivers that are
// never actually reachable on Workers (DATABASE_PROVIDER is always d1 there,
// ASSET_STORAGE_PROVIDER always r2 — see server/db.ts and
// server/storage/index.ts) but that server/db.ts and
// server/storage/s3-asset-storage.ts import unconditionally at module scope.
// Without this, the build either fails outright (pg's raw node:net/node:tls
// usage doesn't bundle for Workers) or ships ~2.8MB of dead weight
// (@aws-sdk/client-s3 alone). See scripts/worker-build/stubs/*.ts for what
// each stub does if ever actually reached (it throws — it shouldn't be).
const stubsDir = fileURLToPath(new URL("./stubs", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

async function main() {
  const result = await build({
    entryPoints: [path.join(repoRoot, "server/worker-entry.ts")],
    outfile: path.join(repoRoot, "dist-worker/worker.js"),
    platform: "node",
    format: "esm",
    bundle: true,
    minify: process.env.WORKER_BUILD_DEBUG !== "true",
    sourcemap: true,
    metafile: true,
    loader: { ".sql": "text" },
    alias: {
      pg: path.join(stubsDir, "pg.ts"),
      "@libsql/client": path.join(stubsDir, "libsql-client.ts"),
      "@aws-sdk/client-s3": path.join(stubsDir, "aws-sdk-client-s3.ts"),
    },
  });

  const outputs = Object.entries(result.metafile.outputs);
  for (const [file, info] of outputs) {
    console.log(`${file}: ${(info.bytes / 1024).toFixed(1)}kb`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
