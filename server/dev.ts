import { spawn, spawnSync } from "node:child_process";

// `just dev` / `bun run dev` entrypoint. Runs two processes so the client
// keeps real Vite dev middleware (HMR, React Fast Refresh) exactly as
// before, while the API is the same Hono app used in production and on
// Workers: Vite (on PORT, what you actually visit) proxies /api and /assets
// to this Hono API server (on API_PORT, internal only). See the proxy
// config in vite.config.ts.
const clientPort = process.env.PORT ?? "5000";
const apiPort = process.env.API_PORT ?? String(Number(clientPort) + 1);

// Reset once before the watched API starts. Never carry the destructive flag
// into hot reloads (or silently skip it when TEST_MODE is enabled).
if (process.env.DB_FORCE_RESEED === "true") {
  const reset = spawnSync("bun", ["server/dev-reset.ts"], { stdio: "inherit", env: process.env });
  if (reset.error) throw reset.error;
  if (reset.status !== 0) process.exit(reset.status ?? 1);
  process.env.DB_FORCE_RESEED = "false";
}

// The browser only ever talks to clientPort (Vite proxies /api through to
// the API server on apiPort) — but its Origin header still says clientPort.
// Better-auth's default trustedOrigins is just [baseURL] (apiPort), so
// without this every sign-in gets rejected as a cross-origin request. See
// server/auth.ts's CLIENT_ORIGIN handling.
const apiEnv = {
  ...process.env,
  PORT: apiPort,
  API_PORT: apiPort,
  CLIENT_ORIGIN: `http://localhost:${clientPort}`,
};
const clientEnv = { ...process.env, API_PORT: apiPort };

const api = spawn("bun", ["--hot", "server/node-entry.ts"], { env: apiEnv, stdio: "inherit" });
const client = spawn("bunx", ["vite", "--host", "127.0.0.1", "--port", clientPort, "--strictPort"], {
  env: clientEnv,
  stdio: "inherit",
});

let shuttingDown = false;
function shutdown(code: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  api.kill();
  client.kill();
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
api.on("exit", (code) => shutdown(code ?? 0));
client.on("exit", (code) => shutdown(code ?? 0));
