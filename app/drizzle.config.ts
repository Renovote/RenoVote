import { defineConfig } from "drizzle-kit";

const DEFAULT_LIBSQL_URL = process.env.DEFAULT_LIBSQL_URL ?? "libsql://localhost:8080?tls=0";

const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_LIBSQL_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for Drizzle.");
}

const isLibsql =
  databaseUrl.startsWith("libsql://") || databaseUrl.startsWith("file:");

const dialect = isLibsql ? "turso" : "postgresql";

export default defineConfig({
  out: "./migrations",
  schema: "./shared/drizzle-schema.ts",
  dialect,
  dbCredentials: isLibsql
    ? {
        url: databaseUrl,
        authToken: process.env.DATABASE_AUTH_TOKEN,
      }
    : {
        url: databaseUrl,
      },
});
