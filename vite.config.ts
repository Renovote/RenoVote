import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "client", "src"),
      "@contracts": path.resolve(rootDir, "contracts"),
      "@database": path.resolve(rootDir, "server", "database"),
    },
  },
  root: path.resolve(rootDir, "client"),
  build: {
    outDir: path.resolve(rootDir, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
    // Dev mode runs two processes (see server/dev.ts): Vite here for the
    // client, and the Hono API (server/node-entry.ts) on API_PORT. This is
    // the same app used in production and on Workers — just proxied in dev
    // so the client keeps real Vite HMR/Fast Refresh.
    proxy: {
      "/api": `http://127.0.0.1:${process.env.API_PORT ?? "5001"}`,
      "/assets": `http://127.0.0.1:${process.env.API_PORT ?? "5001"}`,
      // The MCP endpoint sits outside /api (its own token auth), so it needs its own proxy.
      "/mcp": `http://127.0.0.1:${process.env.API_PORT ?? "5001"}`,
    },
  },
  optimizeDeps: {
    exclude: ["better-auth"],
  },
  ssr: {
    noExternal: ["better-auth"],
  },
  test: {
    globals: true,
    include: ["../tests/client/**/*.{test,spec}.{ts,tsx}"],
    setupFiles: [path.resolve(rootDir, "tests", "client", "setup.ts")],
    css: true,
    alias: {
      "@": path.resolve(rootDir, "client", "src"),
      "@contracts": path.resolve(rootDir, "contracts"),
      "@database": path.resolve(rootDir, "server", "database"),
    },
    environmentMatchGlobs: [["../tests/client/**", "jsdom"]],
    server: {
      deps: {
        inline: ["zod", "drizzle-zod"],
      },
    },
  },
});
