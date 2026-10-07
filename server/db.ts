import { createClient } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import { drizzle as drizzleD1 } from "drizzle-orm/d1";
import { drizzle as drizzlePostgres } from "drizzle-orm/node-postgres";
import { PgTimestamp } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "@database/schema";
import { runtimeConfig } from "./config/runtime";
import type { DatabaseAdapter } from "./database/database-adapter";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

const provider = runtimeConfig.database.provider;
const databaseUrl = runtimeConfig.database.url;

if (provider === "libsql" && databaseUrl.startsWith("file:")) {
  mkdirSync(runtimeConfig.dataDir, { recursive: true });
}

export const connections: {
  libsql?: ReturnType<typeof createClient>;
  pgPool?: Pool;
  d1?: D1Database;
} = {};

type Database = NodePgDatabase<typeof schema>;

// The shared schema uses pg-core timestamps. They write `Date#toISOString()` ("...Z") but,
// for non-timezone columns, read strings back by appending "+0000" — which turns an ISO
// value into an Invalid Date (serialized as null) on libsql/D1. Accept strings that already
// carry a zone and keep the existing behavior for zone-less values such as CURRENT_TIMESTAMP.
PgTimestamp.prototype.mapFromDriverValue = function (value: unknown) {
  if (typeof value !== "string") return value as Date;
  return new Date(/(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(value) ? value : `${value}+0000`);
};

// Node runtimes (libsql/postgres) have their connection details in process.env
// at module load, so they initialize eagerly below. Cloudflare Workers hands
// D1 to us as a per-request binding (env.DB) rather than through process.env,
// so it isn't available yet at module load — the Worker entrypoint calls
// bindD1Database(env.DB) once it has the binding, before any request touches
// the database. `db` is a stable proxy so every existing `import { db }`
// consumer keeps working unchanged in both cases: for Node it's immediately
// live, for D1 it starts working the moment bindD1Database runs.
let dbInstance: Database | undefined;

if (provider === "libsql") {
  const client = createClient({
    url: databaseUrl,
    authToken: runtimeConfig.database.authToken,
  });
  connections.libsql = client;
  dbInstance = drizzleLibsql(client, { schema }) as unknown as Database;
} else if (provider === "postgres") {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: runtimeConfig.database.ssl
      ? {
          rejectUnauthorized: runtimeConfig.database.sslRejectUnauthorized,
          ca: runtimeConfig.database.sslCa,
        }
      : undefined,
  });
  connections.pgPool = pool;
  dbInstance = drizzlePostgres(pool, { schema });
}
// provider === "d1": left unset until bindD1Database(env.DB) is called.

export function bindD1Database(binding: D1Database): void {
  if (connections.d1 === binding) return;
  connections.d1 = binding;
  dbInstance = drizzleD1(binding, { schema }) as unknown as Database;
}

export const db: Database = new Proxy({} as Database, {
  get(_target, prop, _receiver) {
    if (!dbInstance) {
      throw new Error(
        "Database not initialized. On Cloudflare Workers, call bindD1Database(env.DB) before handling requests.",
      );
    }
    const value = Reflect.get(dbInstance as object, prop, dbInstance);
    return typeof value === "function" ? value.bind(dbInstance) : value;
  },
});

// libsql and D1 are both drizzle's sqlite dialect; only postgres differs.
export const dbDialect = provider === "postgres" ? "postgres" : "sqlite";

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
    if (connections.d1) {
      await connections.d1.prepare("select 1").run();
      return;
    }
    throw new Error("Database connection not initialised.");
  },
};
