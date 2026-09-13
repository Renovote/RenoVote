import { defineConfig } from "drizzle-kit";
import { runtimeConfig } from "./server/config/runtime";

const databaseUrl = runtimeConfig.database.url;
const dialect = runtimeConfig.database.provider === "libsql" ? "turso" : "postgresql";

export default defineConfig({
  out: "./migrations",
  schema: "./shared/drizzle-schema.ts",
  dialect,
  dbCredentials: isLibsql
    ? {
        url: databaseUrl,
        authToken: runtimeConfig.database.authToken,
      }
    : {
        url: databaseUrl,
      },
});
