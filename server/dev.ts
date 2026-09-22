import { spawn } from "node:child_process";

// `just dev` / `bun run dev` entrypoint. Runs two processes so the client
// keeps real Vite dev middleware (HMR, React Fast Refresh) exactly as
// before, while the API is the same Hono app used in production and on
// Workers: Vite (on PORT, what you actually visit) proxies /api and /assets
// to this Hono API server (on API_PORT, internal only). See the proxy
// config in vite.config.ts.
const clientPort = process.env.PORT ?? "5000";
const apiPort = process.env.API_PORT ?? String(Number(clientPort) + 1);

const apiEnv = { ...process.env, PORT: apiPort, API_PORT: apiPort };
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
