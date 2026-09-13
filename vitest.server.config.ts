import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "client", "src"),
      "@contracts": path.resolve(rootDir, "contracts"),
      "@database": path.resolve(rootDir, "server", "database"),
    },
  },
  ssr: {
    noExternal: ["better-auth"],
  },
  test: {
    globals: true,
    environment: "node",
    include: ["tests/server/**/*.spec.ts"],
    server: {
      deps: {
        inline: ["zod", "drizzle-zod"],
      },
    },
  },
});
