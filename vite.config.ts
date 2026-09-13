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
