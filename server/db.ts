import { createClient } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import { drizzle as drizzlePostgres } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@shared/drizzle-schema";
import { runtimeConfig } from "./config/runtime";
import type { DatabaseAdapter } from "./database/database-adapter";

const databaseUrl = runtimeConfig.database.url;
const isLibsql = runtimeConfig.database.provider === "libsql";

if (isLibsql && databaseUrl.startsWith("file:")) {
  mkdirSync(runtimeConfig.dataDir, { recursive: true });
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
    authToken: runtimeConfig.database.authToken,
  });
  connections.libsql = client;
  dbInstance = drizzleLibsql(client, { schema }) as unknown as Database;
} else {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: runtimeConfig.database.ssl ? { rejectUnauthorized: false } : undefined,
  });
  connections.pgPool = pool;
  dbInstance = drizzlePostgres(pool, { schema });
}

export const db: Database = dbInstance;
export const dbDialect = isLibsql ? "libsql" : "postgres";

export const databaseAdapter: DatabaseAdapter = {
  provider: runtimeConfig.database.provider,
  async healthCheck(): Promise<void> {
    if (connections.libsql) {
      await connections.libsql.execute("select 1");
      return;
    }
    if (connections.pgPool) {
      await connections.pgPool.query("select 1");
      return;
    }
    throw new Error("Database connection not initialised.");
  },
};
