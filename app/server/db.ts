import { createClient } from "@libsql/client";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import { drizzle as drizzlePostgres } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@shared/drizzle-schema";

const DEFAULT_LIBSQL_URL =
  process.env.DEFAULT_LIBSQL_URL ?? "libsql://localhost:8080?tls=0";

const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_LIBSQL_URL;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL must be set. Provide it via environment or .env file.",
  );
}

const isLibsql =
  databaseUrl.startsWith("libsql://") || databaseUrl.startsWith("file:");
const isPostgres =
  databaseUrl.startsWith("postgres://") ||
  databaseUrl.startsWith("postgresql://");

if (!isLibsql && !isPostgres) {
  throw new Error(
    `Unsupported DATABASE_URL scheme for "${databaseUrl}". Use libsql:// or postgresql://`,
  );
}

export const connections: {
  libsql?: ReturnType<typeof createClient>;
  pgPool?: Pool;
} = {};

import type { NodePgDatabase } from "drizzle-orm/node-postgres";

type Database = NodePgDatabase<typeof schema>;

let dbInstance: Database;
if (isLibsql) {
  const client = createClient({
    url: databaseUrl,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
  connections.libsql = client;
  dbInstance = drizzleLibsql(client, { schema }) as unknown as Database;
} else {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl:
      process.env.DATABASE_SSL === "true" || databaseUrl.includes("sslmode=")
        ? { rejectUnauthorized: false }
        : undefined,
  });
  connections.pgPool = pool;
  dbInstance = drizzlePostgres(pool, { schema });
}

export const db: Database = dbInstance;
export const dbDialect = isLibsql ? "libsql" : "postgres";
