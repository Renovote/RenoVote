import schemaSql from "../sql/schema.sql?raw";
import { db, connections } from "./db";
import { seedDatabase, seedDemoCredentials, seedConfiguredAdmin, seedConfiguredAdminDemo, wipeSeedData } from "../sql/seed";
import { seedSampleAssets } from "../sql/seed-assets";
import { SAMPLE_ASSETS } from "../sql/demo-assets";
import { getEntitlements } from "./entitlements";
import { users, projects } from "@database/schema";
import { eq } from "drizzle-orm";
import { nonEmpty, runtimeConfig } from "./config/runtime";
import { reconcileEntitlements } from "./services/entitlements-reconcile";

const TRUE_STRINGS = new Set(["1", "true", "yes", "on"]);
const FALSE_STRINGS = new Set(["0", "false", "no", "off"]);

function coerceBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (TRUE_STRINGS.has(normalized)) {
      return true;
    }
    if (FALSE_STRINGS.has(normalized)) {
      return false;
    }
  }
  return fallback;
}

function coerceNullableBoolean(value: unknown): boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  return coerceBoolean(value, false);
}

function toSqliteBool(value: boolean | null): number | null {
  if (value === null) {
    return null;
  }
  return value ? 1 : 0;
}

/** Row values read back from sqlite (ids, TEXT timestamps) are always strings. */
function asText(value: unknown): string {
  return String(value);
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string") {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Runs a statement against whichever SQLite-family connection is active
 * (libSQL or D1 — both speak the same SQL dialect). D1 has no BEGIN/COMMIT
 * support, so this is only for statements that don't need to be part of a
 * larger atomic unit; see runAtomicSqliteFamilyMigration for those.
 */
async function execSqliteFamily(
  query: string | { sql: string; args?: unknown[] },
): Promise<{ rows: Record<string, unknown>[] }> {
  if (connections.libsql) {
    return connections.libsql.execute(query as never);
  }
  if (connections.d1) {
    const sql = typeof query === "string" ? query : query.sql;
    const args = typeof query === "string" ? [] : query.args ?? [];
    const stmt = connections.d1.prepare(sql);
    const bound = args.length ? stmt.bind(...args) : stmt;
    const result = await bound.all();
    return { rows: (result.results ?? []) as Record<string, unknown>[] };
  }
  throw new Error("No SQLite-family (libsql/d1) database connection initialised.");
}

/**
 * Runs an ordered list of write statements atomically on whichever
 * SQLite-family connection is active. libSQL gets real BEGIN/COMMIT/ROLLBACK
 * (runSqliteTransaction); D1 has no interactive transactions, so its
 * statements are collected up front and executed with db.batch(), which D1
 * guarantees runs atomically.
 */
async function runAtomicSqliteFamilyMigration(
  buildLibsqlSteps: () => Promise<void>,
  buildD1Statements: () => Promise<D1PreparedStatement[]>,
): Promise<void> {
  if (connections.libsql) {
    await runSqliteTransaction(buildLibsqlSteps);
    return;
  }
  if (connections.d1) {
    const statements = await buildD1Statements();
    if (statements.length > 0) {
      await connections.d1.batch(statements as [D1PreparedStatement, ...D1PreparedStatement[]]);
    }
    return;
  }
  throw new Error("No SQLite-family (libsql/d1) database connection initialised.");
}

async function sqliteTableHasColumn(table: string, column: string): Promise<boolean> {
  if (!connections.libsql && !connections.d1) {
    return false;
  }
  const result = await execSqliteFamily(`PRAGMA table_info('${table}')`);
  return result.rows.some((row: Record<string, unknown>) => row?.name === column);
}

async function runSqliteTransaction(handler: () => Promise<void>): Promise<void> {
  if (!connections.libsql) {
    return;
  }

  const isNoTransactionError = (error: unknown): boolean => {
    const message = (error as Error | undefined)?.message ?? "";
    return /no transaction/i.test(message);
  };

  let began = false;
  try {
    await connections.libsql.execute("BEGIN");
    began = true;
  } catch (error) {
    // If BEGIN fails because a transaction is already active, rethrow.
    if (!isNoTransactionError(error)) {
      throw error;
    }
  }

  try {
    await handler();
    if (began) {
      try {
        await connections.libsql.execute("COMMIT");
        began = false;
      } catch (commitError) {
        if (!isNoTransactionError(commitError)) {
          throw commitError;
        }
      }
    }
  } catch (error) {
    if (began) {
      try {
        await connections.libsql.execute("ROLLBACK");
      } catch (rollbackError) {
        if (!isNoTransactionError(rollbackError)) {
          throw rollbackError;
        }
      }
    }
    throw error;
  }
}

const PROJECT_VISIBILITY_SETTINGS_RENAME_SQL =
  "ALTER TABLE project_visibility_settings RENAME TO project_visibility_settings__old";
const PROJECT_VISIBILITY_SETTINGS_CREATE_SQL = `
      CREATE TABLE project_visibility_settings (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        project_id TEXT NOT NULL UNIQUE,
        default_new_items_public INTEGER NOT NULL DEFAULT 0,
        show_prices_public INTEGER NOT NULL DEFAULT 1,
        show_progress_public INTEGER NOT NULL DEFAULT 1,
        show_dates_public INTEGER NOT NULL DEFAULT 1,
        show_footer_public INTEGER NOT NULL DEFAULT 1,
        hero_display_mode TEXT NOT NULL DEFAULT 'static',
        footer_contact_email TEXT,
        footer_instagram_url TEXT,
        footer_pinterest_url TEXT,
        created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
        updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `;
const PROJECT_VISIBILITY_SETTINGS_INSERT_SQL = `INSERT INTO project_visibility_settings
          (id, project_id, default_new_items_public, show_prices_public, show_progress_public, show_dates_public, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
const PROJECT_VISIBILITY_SETTINGS_DROP_SQL = "DROP TABLE project_visibility_settings__old";

function projectVisibilitySettingsInsertArgs(row: Record<string, unknown>): Array<string | number | null> {
  const settings = parseJsonObject(row["visibility_settings"]);
  const createdAt = row["created_at"] ?? new Date().toISOString();
  const updatedAt = row["updated_at"] ?? createdAt;
  return [
    asText(row["id"]),
    asText(row["project_id"]),
    toSqliteBool(coerceBoolean(settings["defaultNewItemsPublic"], false)),
    toSqliteBool(coerceBoolean(settings["showPricesPublic"] ?? settings["showPrices"], true)),
    toSqliteBool(coerceBoolean(settings["showProgressPublic"] ?? settings["showProgress"], true)),
    toSqliteBool(coerceBoolean(settings["showDatesPublic"] ?? settings["showDates"], true)),
    asText(createdAt),
    asText(updatedAt),
  ];
}

async function migrateSqliteProjectVisibilitySettings(): Promise<void> {
  if (!connections.libsql && !connections.d1) {
    return;
  }
  const hasColumn = await sqliteTableHasColumn("project_visibility_settings", "default_new_items_public");
  if (hasColumn) {
    return;
  }

  const existing = await execSqliteFamily(
    "SELECT id, project_id, visibility_settings, created_at, updated_at FROM project_visibility_settings",
  );
  const rows = existing.rows as Array<Record<string, unknown>>;

  await runAtomicSqliteFamilyMigration(
    async () => {
      await connections.libsql!.execute(PROJECT_VISIBILITY_SETTINGS_RENAME_SQL);
      await connections.libsql!.execute(PROJECT_VISIBILITY_SETTINGS_CREATE_SQL);
      for (const row of rows) {
        await connections.libsql!.execute({
          sql: PROJECT_VISIBILITY_SETTINGS_INSERT_SQL,
          args: projectVisibilitySettingsInsertArgs(row),
        });
      }
      await connections.libsql!.execute(PROJECT_VISIBILITY_SETTINGS_DROP_SQL);
    },
    async () => [
      connections.d1!.prepare(PROJECT_VISIBILITY_SETTINGS_RENAME_SQL),
      connections.d1!.prepare(PROJECT_VISIBILITY_SETTINGS_CREATE_SQL),
      ...rows.map((row) =>
        connections.d1!.prepare(PROJECT_VISIBILITY_SETTINGS_INSERT_SQL).bind(...projectVisibilitySettingsInsertArgs(row)),
      ),
      connections.d1!.prepare(PROJECT_VISIBILITY_SETTINGS_DROP_SQL),
    ],
  );
}

function firstDefined(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (obj[key] !== undefined) {
      return obj[key];
    }
  }
  return undefined;
}

interface OverrideTableMigration {
  table: string;
  idColumn: string;
  legacyJsonColumn: string;
  parentTable: string;
  columns: Array<{ name: string; keys: string[] }>;
}

async function migrateOverrideTable(options: OverrideTableMigration): Promise<void> {
  const { table, idColumn, legacyJsonColumn, parentTable, columns } = options;
  const hasColumn = await sqliteTableHasColumn(table, columns[0].name);
  if (hasColumn) {
    return;
  }

  const oldTable = `${table}__old`;
  const renameSql = `ALTER TABLE ${table} RENAME TO ${oldTable}`;
  const columnDefs = columns.map((column) => `${column.name} INTEGER`).join(",\n          ");
  const createSql = `
        CREATE TABLE ${table} (
          id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
          ${idColumn} TEXT NOT NULL UNIQUE,
          ${columnDefs},
          created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
          updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
          FOREIGN KEY (${idColumn}) REFERENCES ${parentTable}(id) ON DELETE CASCADE
        )
      `;
  const insertSql = `INSERT INTO ${table}
          (id, ${idColumn}, ${columns.map((column) => column.name).join(", ")}, created_at, updated_at)
          VALUES (?, ?, ${columns.map(() => "?").join(", ")}, ?, ?)`;
  const dropSql = `DROP TABLE ${oldTable}`;

  const existing = await execSqliteFamily(
    `SELECT id, ${idColumn}, ${legacyJsonColumn}, created_at, updated_at FROM ${table}`,
  );
  const rows = existing.rows as Array<Record<string, unknown>>;

  const buildArgs = (row: Record<string, unknown>): Array<string | number | null> => {
    const overrides = parseJsonObject(row[legacyJsonColumn]);
    const createdAt = row["created_at"] ?? new Date().toISOString();
    const updatedAt = row["updated_at"] ?? createdAt;
    return [
      asText(row["id"]),
      asText(row[idColumn]),
      ...columns.map((column) => toSqliteBool(coerceNullableBoolean(firstDefined(overrides, column.keys)))),
      asText(createdAt),
      asText(updatedAt),
    ];
  };

  await runAtomicSqliteFamilyMigration(
    async () => {
      await connections.libsql!.execute(renameSql);
      await connections.libsql!.execute(createSql);
      for (const row of rows) {
        await connections.libsql!.execute({ sql: insertSql, args: buildArgs(row) });
      }
      await connections.libsql!.execute(dropSql);
    },
    async () => [
      connections.d1!.prepare(renameSql),
      connections.d1!.prepare(createSql),
      ...rows.map((row) => connections.d1!.prepare(insertSql).bind(...buildArgs(row))),
      connections.d1!.prepare(dropSql),
    ],
  );
}

async function migrateSqliteVisibilityOverrides(): Promise<void> {
  if (!connections.libsql && !connections.d1) {
    return;
  }

  const priceProgressDates = [
    { name: "show_price", keys: ["showPrice", "show_price"] },
    { name: "show_progress", keys: ["showProgress", "show_progress"] },
    { name: "show_dates", keys: ["showDates", "show_dates"] },
  ];

  await migrateOverrideTable({
    table: "phase_visibility_overrides",
    idColumn: "phase_id",
    legacyJsonColumn: "phase_overrides",
    parentTable: "phases",
    columns: priceProgressDates,
  });
  await migrateOverrideTable({
    table: "task_visibility_overrides",
    idColumn: "task_id",
    legacyJsonColumn: "task_overrides",
    parentTable: "tasks",
    columns: priceProgressDates,
  });
  await migrateOverrideTable({
    table: "idea_visibility_overrides",
    idColumn: "idea_id",
    legacyJsonColumn: "idea_overrides",
    parentTable: "ideas",
    columns: [{ name: "show_price", keys: ["showPrice", "show_price"] }],
  });
}

function isMissingColumnError(error: unknown, column: string): boolean {
  const message = (error as Error | undefined)?.message?.toLowerCase() ?? "";
  return message.includes(`column "${column.toLowerCase()}" does not exist`);
}

async function migratePostgresVisibilityTables(): Promise<void> {
  if (!connections.pgPool) {
    return;
  }

  await connections.pgPool.query(`
    ALTER TABLE project_visibility_settings
      ADD COLUMN IF NOT EXISTS default_new_items_public BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS show_prices_public BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS show_progress_public BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS show_dates_public BOOLEAN NOT NULL DEFAULT TRUE
  `);

  try {
    await connections.pgPool.query(`
      UPDATE project_visibility_settings
      SET
        default_new_items_public = COALESCE((visibility_settings::jsonb ->> 'defaultNewItemsPublic')::BOOLEAN, default_new_items_public),
        show_prices_public = COALESCE((visibility_settings::jsonb ->> 'showPricesPublic')::BOOLEAN, show_prices_public),
        show_progress_public = COALESCE((visibility_settings::jsonb ->> 'showProgressPublic')::BOOLEAN, show_progress_public),
        show_dates_public = COALESCE((visibility_settings::jsonb ->> 'showDatesPublic')::BOOLEAN, show_dates_public)
      WHERE visibility_settings IS NOT NULL
    `);
    await connections.pgPool.query("ALTER TABLE project_visibility_settings DROP COLUMN IF EXISTS visibility_settings");
  } catch (error) {
    if (!isMissingColumnError(error, "visibility_settings")) {
      throw error;
    }
  }

  const overrideTables = [
    {
      name: "phase_visibility_overrides",
      legacy: "phase_overrides",
      steps: [
        { column: "show_price", key: "showPrice" },
        { column: "show_progress", key: "showProgress" },
        { column: "show_dates", key: "showDates" },
      ],
    },
    {
      name: "task_visibility_overrides",
      legacy: "task_overrides",
      steps: [
        { column: "show_price", key: "showPrice" },
        { column: "show_progress", key: "showProgress" },
        { column: "show_dates", key: "showDates" },
      ],
    },
    {
      name: "idea_visibility_overrides",
      legacy: "idea_overrides",
      steps: [{ column: "show_price", key: "showPrice" }],
    },
  ] as const;

  for (const table of overrideTables) {
    const columnSql = table.steps
      .map((step) => `ADD COLUMN IF NOT EXISTS ${step.column} BOOLEAN`)
      .join(",\n        ");
    await connections.pgPool.query(`
      ALTER TABLE ${table.name}
        ${columnSql}
    `);
    try {
      const setClauses = table.steps
        .map(
          (step) =>
            `${step.column} = COALESCE((${table.legacy}::jsonb ->> '${step.key}')::BOOLEAN, ${step.column})`,
        )
        .join(",\n        ");
      await connections.pgPool.query(`
        UPDATE ${table.name}
        SET
          ${setClauses}
        WHERE ${table.legacy} IS NOT NULL
      `);
      await connections.pgPool.query(`ALTER TABLE ${table.name} DROP COLUMN IF EXISTS ${table.legacy}`);
    } catch (error) {
      if (!isMissingColumnError(error, table.legacy)) {
        throw error;
      }
    }
  }
}

// Bump when applySchema changes in a way the statement lists below don't capture
// (the migrate* helpers, the backfill UPDATEs, the default-project pass).
const SCHEMA_REVISION = 1;

async function schemaFingerprint(parts: string[]): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${SCHEMA_REVISION}\n${parts.join(";\n")}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Cloudflare Workers start a fresh isolate often, and each start used to replay
// every CREATE/ALTER/backfill, the entitlement reconcile and the sample-image
// check as sequential D1/R2 round trips before the first request could be
// answered. What has already been done is stored as fingerprints, read back in
// a single SELECT, so an isolate on an unchanged deployment skips all of it.
// (Long-lived Node processes bootstrap once per process, so they always run it.)
type BootstrapState = Map<string, string>;

async function loadD1State(): Promise<BootstrapState | undefined> {
  const d1 = connections.d1;
  if (!d1) return undefined;
  try {
    const result = await d1.prepare("SELECT id, fingerprint FROM schema_state").all<{ id: string; fingerprint: string }>();
    return new Map((result.results ?? []).map((row) => [row.id, row.fingerprint]));
  } catch (error) {
    if (!/no such table/i.test((error as Error).message ?? "")) throw error;
    await d1.prepare("CREATE TABLE IF NOT EXISTS schema_state (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL)").run();
    return new Map();
  }
}

async function saveD1State(id: string, fingerprint: string): Promise<void> {
  await connections.d1?.prepare("INSERT INTO schema_state (id, fingerprint) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET fingerprint = excluded.fingerprint")
    .bind(id, fingerprint).run();
}

async function applySchema(state?: BootstrapState) {
  const statements = schemaSql
    .split(/;\s*\n/)
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);

  const sqliteAlterStatements = [
    "ALTER TABLE published_versions ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE published_versions ADD COLUMN is_snapshot INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE published_versions ADD COLUMN is_latest_published INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE published_versions ADD COLUMN phases TEXT",
    "ALTER TABLE published_versions ADD COLUMN tasks TEXT",
    "ALTER TABLE published_versions ADD COLUMN ideas TEXT",
    "ALTER TABLE published_versions ADD COLUMN visibility_settings TEXT",
    "ALTER TABLE published_versions ADD COLUMN phase_overrides TEXT",
    "ALTER TABLE published_versions ADD COLUMN task_overrides TEXT",
    "ALTER TABLE published_versions ADD COLUMN idea_overrides TEXT",
    "ALTER TABLE published_versions ADD COLUMN description TEXT",
    "ALTER TABLE users ADD COLUMN name TEXT NOT NULL DEFAULT 'User'",
    "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE project_invitations ADD COLUMN role TEXT NOT NULL DEFAULT 'viewer'",
    "ALTER TABLE address_memberships ADD COLUMN scope TEXT",
    "ALTER TABLE project_members ADD COLUMN scope TEXT",
    "ALTER TABLE project_invitations ADD COLUMN scope TEXT",
    "ALTER TABLE addresses ADD COLUMN floorplan_url TEXT",
    "ALTER TABLE addresses ADD COLUMN show_name_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE addresses ADD COLUMN show_street_public INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE addresses ADD COLUMN show_city_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE addresses ADD COLUMN show_state_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE addresses ADD COLUMN show_zip_code_public INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE addresses ADD COLUMN show_country_public INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE projects ADD COLUMN use_address_floorplan INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE projects ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE projects ADD COLUMN featured_image_url TEXT",
    "ALTER TABLE projects ADD COLUMN starting_image_url TEXT",
    "ALTER TABLE projects ADD COLUMN estimated_budget NUMERIC",
    "ALTER TABLE projects ADD COLUMN actual_budget NUMERIC",
    "ALTER TABLE projects ADD COLUMN showcase_copy TEXT",
    "ALTER TABLE projects ADD COLUMN auto_publish INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tasks ADD COLUMN featured_photo_url TEXT",
    "ALTER TABLE tasks ADD COLUMN is_diy INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tasks ADD COLUMN diy_savings REAL NOT NULL DEFAULT 0",
    "ALTER TABLE task_photos ADD COLUMN photo_type TEXT",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_footer_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE project_visibility_settings ADD COLUMN hero_display_mode TEXT NOT NULL DEFAULT 'static'",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_phases_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_tasks_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_ideas_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_vendors_public INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_cost_items_public INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE project_visibility_settings ADD COLUMN show_floorplan_public INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE project_visibility_settings ADD COLUMN footer_contact_email TEXT",
    "ALTER TABLE project_visibility_settings ADD COLUMN footer_instagram_url TEXT",
    "ALTER TABLE project_visibility_settings ADD COLUMN footer_pinterest_url TEXT",
    "ALTER TABLE idea_visibility_overrides ADD COLUMN show_dates INTEGER",
    "ALTER TABLE ideas ADD COLUMN planned_date TEXT",
    "ALTER TABLE ideas ADD COLUMN reported_at TEXT",
    "ALTER TABLE published_versions ADD COLUMN project_snapshot TEXT NOT NULL DEFAULT '{}'",
    "ALTER TABLE published_versions ADD COLUMN cost_items TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE published_versions ADD COLUMN task_costs TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE published_versions ADD COLUMN featured_items TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE published_versions ADD COLUMN task_photos TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE published_versions ADD COLUMN floorplan_rooms TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE floorplan_rooms ADD COLUMN address_id TEXT",
    "ALTER TABLE floorplan_rooms ADD COLUMN x REAL",
    "ALTER TABLE floorplan_rooms ADD COLUMN y REAL",
    "ALTER TABLE floorplan_rooms ADD COLUMN polygon TEXT",
    `CREATE TABLE IF NOT EXISTS featured_items (
      id TEXT PRIMARY KEY, idea_id TEXT NOT NULL, task_id TEXT, source_url TEXT,
      name TEXT NOT NULL, description TEXT, image_url TEXT, retailer_name TEXT,
      observed_price REAL, currency TEXT NOT NULL DEFAULT 'USD', is_public INTEGER NOT NULL DEFAULT 0,
      scraped_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
    )`,
    "ALTER TABLE featured_items ADD COLUMN renovote_affiliate INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE featured_items ADD COLUMN purchased_price REAL",
    "ALTER TABLE users ADD COLUMN preferred_currency TEXT NOT NULL DEFAULT 'USD'",
    "ALTER TABLE users ADD COLUMN image_compression INTEGER",
    "ALTER TABLE vendors ADD COLUMN show_price_public INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE addresses ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE addresses ADD COLUMN archived_at TEXT",
    "ALTER TABLE projects ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE projects ADD COLUMN archived_at TEXT",
    "ALTER TABLE phases ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE phases ADD COLUMN archived_at TEXT",
    "ALTER TABLE tasks ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tasks ADD COLUMN archived_at TEXT",
    "ALTER TABLE ideas ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ideas ADD COLUMN archived_at TEXT",
    `CREATE TABLE IF NOT EXISTS entitlement_reconciliations (
      id TEXT PRIMARY KEY, archived_project_ids TEXT NOT NULL, unpublished_project_ids TEXT NOT NULL,
      archived_items TEXT NOT NULL, acknowledged_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS affiliate_lookups (
      clean_url TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', affiliate_url TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT NOT NULL, checked_at TEXT
    )`,
  ];

  const postgresAlterStatements = [
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS is_snapshot BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS is_latest_published BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS phases JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS tasks JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS ideas JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS visibility_settings JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS phase_overrides JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS task_overrides JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS idea_overrides JSONB",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS description TEXT",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'User'",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE project_invitations ADD COLUMN IF NOT EXISTS role project_role NOT NULL DEFAULT 'viewer'",
    "ALTER TABLE address_memberships ADD COLUMN IF NOT EXISTS scope TEXT",
    "ALTER TABLE project_members ADD COLUMN IF NOT EXISTS scope TEXT",
    "ALTER TABLE project_invitations ADD COLUMN IF NOT EXISTS scope TEXT",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS floorplan_url TEXT",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS show_name_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS show_street_public BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS show_city_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS show_state_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS show_zip_code_public BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS show_country_public BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS use_address_floorplan BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS featured_image_url TEXT",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS starting_image_url TEXT",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS estimated_budget NUMERIC(12,2)",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS actual_budget NUMERIC(12,2)",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS showcase_copy JSONB",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS auto_publish BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS featured_photo_url TEXT",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_diy BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS diy_savings NUMERIC(12,2) NOT NULL DEFAULT 0",
    "ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS photo_type TEXT",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_footer_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS hero_display_mode TEXT NOT NULL DEFAULT 'static'",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_phases_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_tasks_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_ideas_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_vendors_public BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_cost_items_public BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_floorplan_public BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS footer_contact_email TEXT",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS footer_instagram_url TEXT",
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS footer_pinterest_url TEXT",
    "ALTER TABLE idea_visibility_overrides ADD COLUMN IF NOT EXISTS show_dates BOOLEAN",
    "ALTER TABLE ideas ADD COLUMN IF NOT EXISTS planned_date TIMESTAMP",
    "ALTER TABLE ideas ADD COLUMN IF NOT EXISTS reported_at TIMESTAMP",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS project_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS cost_items JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS task_costs JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS featured_items JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS task_photos JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE published_versions ADD COLUMN IF NOT EXISTS floorplan_rooms JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS address_id TEXT",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS x DOUBLE PRECISION",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS y DOUBLE PRECISION",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS polygon TEXT",
    `CREATE TABLE IF NOT EXISTS featured_items (
      id TEXT PRIMARY KEY, idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL, source_url TEXT, name TEXT NOT NULL,
      description TEXT, image_url TEXT, retailer_name TEXT, observed_price NUMERIC(12,2),
      currency VARCHAR(3) NOT NULL DEFAULT 'USD', is_public BOOLEAN NOT NULL DEFAULT FALSE,
      scraped_at TIMESTAMP, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS renovote_affiliate BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS purchased_price NUMERIC(12,2)",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_currency VARCHAR(3) NOT NULL DEFAULT 'USD'",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS image_compression BOOLEAN",
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS show_price_public BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP",
    "ALTER TABLE phases ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE phases ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP",
    "ALTER TABLE ideas ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE ideas ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP",
    `CREATE TABLE IF NOT EXISTS entitlement_reconciliations (
      id TEXT PRIMARY KEY, archived_project_ids JSONB NOT NULL, unpublished_project_ids JSONB NOT NULL,
      archived_items JSONB NOT NULL, acknowledged_at TIMESTAMP, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS affiliate_lookups (
      clean_url TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', affiliate_url TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT NOT NULL, checked_at TEXT
    )`,
  ];

  const fingerprint = connections.d1 ? await schemaFingerprint([...statements, ...sqliteAlterStatements]) : "";
  if (state?.get("schema") === fingerprint) {
    return;
  }

  if (connections.libsql) {
    for (const statement of statements) {
      await connections.libsql.execute(statement);
    }
    for (const alter of sqliteAlterStatements) {
      try {
        await connections.libsql.execute(alter);
      } catch (error) {
        const message = (error as Error).message ?? "";
        if (!message.includes("duplicate column name")) {
          throw error;
        }
      }
    }
    await migrateSqliteProjectVisibilitySettings();
    await migrateSqliteVisibilityOverrides();
    await connections.libsql.execute(
      "UPDATE published_versions SET phases = COALESCE(phases, '[]'), tasks = COALESCE(tasks, '[]'), ideas = COALESCE(ideas, '[]'), visibility_settings = COALESCE(visibility_settings, '{}'), phase_overrides = COALESCE(phase_overrides, '{}'), task_overrides = COALESCE(task_overrides, '{}'), idea_overrides = COALESCE(idea_overrides, '{}'), project_snapshot = COALESCE(project_snapshot, '{}'), cost_items = COALESCE(cost_items, '[]'), task_costs = COALESCE(task_costs, '[]'), floorplan_rooms = COALESCE(floorplan_rooms, '[]'), is_snapshot = COALESCE(is_snapshot, 0), is_latest_published = COALESCE(is_latest_published, 0), version_number = COALESCE(version_number, 1)",
    );
    await connections.libsql.execute(
      "UPDATE users SET name = COALESCE(name, 'User'), email_verified = COALESCE(email_verified, 0)",
    );
    await connections.libsql.execute(
      "UPDATE project_invitations SET role = COALESCE(role, 'viewer')",
    );
    await connections.libsql.execute(
      "UPDATE address_memberships SET scope = COALESCE(scope, 'address:' || address_id)",
    );
    await connections.libsql.execute(
      "UPDATE project_members SET scope = COALESCE(scope, 'project:' || project_id)",
    );
    await connections.libsql.execute(
      "UPDATE project_invitations SET scope = COALESCE(scope, 'project:' || project_id)",
    );
    await connections.libsql.execute(
      "UPDATE projects SET use_address_floorplan = COALESCE(use_address_floorplan, 1)",
    );
    await connections.libsql.execute(
      `UPDATE floorplan_rooms
       SET address_id = (
         SELECT address_id FROM projects WHERE projects.id = floorplan_rooms.project_id
       )
       WHERE address_id IS NULL`,
    );
    await connections.libsql.execute(
      "UPDATE floorplan_rooms SET x = COALESCE(x, 0), y = COALESCE(y, 0)",
    );
  } else if (connections.d1) {
    const d1 = connections.d1;
    const d1Run = (sqlText: string) => d1.prepare(sqlText).run();

    for (const statement of statements) {
      await d1Run(statement);
    }
    for (const alter of sqliteAlterStatements) {
      try {
        await d1Run(alter);
      } catch (error) {
        const message = (error as Error).message ?? "";
        if (!message.includes("duplicate column name")) {
          throw error;
        }
      }
    }
    await migrateSqliteProjectVisibilitySettings();
    await migrateSqliteVisibilityOverrides();
    await d1Run(
      "UPDATE published_versions SET phases = COALESCE(phases, '[]'), tasks = COALESCE(tasks, '[]'), ideas = COALESCE(ideas, '[]'), visibility_settings = COALESCE(visibility_settings, '{}'), phase_overrides = COALESCE(phase_overrides, '{}'), task_overrides = COALESCE(task_overrides, '{}'), idea_overrides = COALESCE(idea_overrides, '{}'), project_snapshot = COALESCE(project_snapshot, '{}'), cost_items = COALESCE(cost_items, '[]'), task_costs = COALESCE(task_costs, '[]'), floorplan_rooms = COALESCE(floorplan_rooms, '[]'), is_snapshot = COALESCE(is_snapshot, 0), is_latest_published = COALESCE(is_latest_published, 0), version_number = COALESCE(version_number, 1)",
    );
    await d1Run(
      "UPDATE users SET name = COALESCE(name, 'User'), email_verified = COALESCE(email_verified, 0)",
    );
    await d1Run(
      "UPDATE project_invitations SET role = COALESCE(role, 'viewer')",
    );
    await d1Run(
      "UPDATE address_memberships SET scope = COALESCE(scope, 'address:' || address_id)",
    );
    await d1Run(
      "UPDATE project_members SET scope = COALESCE(scope, 'project:' || project_id)",
    );
    await d1Run(
      "UPDATE project_invitations SET scope = COALESCE(scope, 'project:' || project_id)",
    );
    await d1Run(
      "UPDATE projects SET use_address_floorplan = COALESCE(use_address_floorplan, 1)",
    );
    await d1Run(
      `UPDATE floorplan_rooms
       SET address_id = (
         SELECT address_id FROM projects WHERE projects.id = floorplan_rooms.project_id
       )
       WHERE address_id IS NULL`,
    );
    await d1Run(
      "UPDATE floorplan_rooms SET x = COALESCE(x, 0), y = COALESCE(y, 0)",
    );
  } else if (connections.pgPool) {
    for (const statement of statements) {
      await connections.pgPool.query(statement);
    }
    for (const alter of postgresAlterStatements) {
      await connections.pgPool.query(alter);
    }
    await migratePostgresVisibilityTables();
    await connections.pgPool.query(
      "UPDATE published_versions SET phases = COALESCE(phases, '[]'::jsonb), tasks = COALESCE(tasks, '[]'::jsonb), ideas = COALESCE(ideas, '[]'::jsonb), visibility_settings = COALESCE(visibility_settings, '{}'::jsonb), phase_overrides = COALESCE(phase_overrides, '{}'::jsonb), task_overrides = COALESCE(task_overrides, '{}'::jsonb), idea_overrides = COALESCE(idea_overrides, '{}'::jsonb), project_snapshot = COALESCE(project_snapshot, '{}'::jsonb), cost_items = COALESCE(cost_items, '[]'::jsonb), task_costs = COALESCE(task_costs, '[]'::jsonb), floorplan_rooms = COALESCE(floorplan_rooms, '[]'::jsonb), is_snapshot = COALESCE(is_snapshot, FALSE), is_latest_published = COALESCE(is_latest_published, FALSE), version_number = COALESCE(version_number, 1)",
    );
    await connections.pgPool.query(
      "UPDATE users SET name = COALESCE(name, 'User'), email_verified = COALESCE(email_verified, FALSE)",
    );
    await connections.pgPool.query(
      "UPDATE project_invitations SET role = COALESCE(role, 'viewer')",
    );
    await connections.pgPool.query(
      "UPDATE address_memberships SET scope = COALESCE(scope, CONCAT('address:', address_id))",
    );
    await connections.pgPool.query(
      "UPDATE project_members SET scope = COALESCE(scope, CONCAT('project:', project_id))",
    );
    await connections.pgPool.query(
      "UPDATE project_invitations SET scope = COALESCE(scope, CONCAT('project:', project_id))",
    );
    await connections.pgPool.query(
      "UPDATE projects SET use_address_floorplan = COALESCE(use_address_floorplan, TRUE)",
    );
    await connections.pgPool.query(
      `UPDATE floorplan_rooms
       SET address_id = projects.address_id
       FROM projects
       WHERE floorplan_rooms.project_id = projects.id
         AND floorplan_rooms.address_id IS NULL`,
    );
    await connections.pgPool.query(
      "UPDATE floorplan_rooms SET x = COALESCE(x, 0), y = COALESCE(y, 0)",
    );
  } else {
    throw new Error("Database connection not initialised.");
  }

  const projectRows = await db
    .select({
      id: projects.id,
      addressId: projects.addressId,
      isDefault: projects.isDefault,
      createdAt: projects.createdAt,
    })
    .from(projects);

  const groupedProjects = new Map<string, typeof projectRows>();
  for (const row of projectRows) {
    const group = groupedProjects.get(row.addressId) ?? [];
    group.push(row);
    groupedProjects.set(row.addressId, group);
  }

  for (const [addressId, groupRows] of groupedProjects) {
    if (groupRows.some((row) => row.isDefault)) {
      continue;
    }
    const sorted = groupRows.sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return aTime - bTime;
    });
    const first = sorted[0];
    if (first) {
      await db
        .update(projects)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(eq(projects.id, first.id));
    }
  }
  if (connections.d1) {
    await saveD1State("schema", fingerprint);
  }
}

async function shouldSeed(force: boolean) {
  if (force) {
    return true;
  }

  const existingUser = await db.query.users.findFirst({
    columns: { id: true },
    where: eq(users.id, nonEmpty(process.env.DEFAULT_USER_ID) ?? "demo-user"),
  });

  return !existingUser;
}

export interface BootstrapDatabaseOptions {
  skipSeed?: boolean;
  forceSeed?: boolean;
}

export async function bootstrapDatabase(
  options: BootstrapDatabaseOptions = {},
) {
  const state = await loadD1State();
  await applySchema(state);

  // Runs on every boot, not just after a detected downgrade — there's no
  // live billing webhook (PLAN_TIER is a static env var flipped by whoever
  // provisions the instance, then it restarts), so "the plan changed" has no
  // event to hook other than "the process started up again." The pass is
  // idempotent, so a boot where nothing changed just confirms usage is
  // already within limits and does nothing.
  // On D1 it is skipped while the plan (tier and its limits) is the same as the
  // last completed pass, which is the only thing that can make usage newly
  // exceed a limit; the fingerprint covers exactly that.
  const reconcileFingerprint = state ? await schemaFingerprint([JSON.stringify(getEntitlements())]) : "";
  if (state?.get("reconcile") !== reconcileFingerprint) {
    await reconcileEntitlements();
    if (state) await saveD1State("reconcile", reconcileFingerprint);
  }

  if (options.skipSeed) {
    return;
  }

  const envForce = process.env.DB_FORCE_RESEED === "true";
  const force = options.forceSeed ?? envForce;

  // A commercial tenant is provisioned for one real paying customer, not a
  // demo install - it should never get a fake "Demo User"/"Casey
  // Collaborator" account, a fictional "Sample Renovation Project," or a
  // pending invitation addressed to nobody real. Confirmed by hand: this was
  // showing up in a genuinely new commercial tenant, entirely disconnected
  // from the real owner's own account (JIT-provisioned separately through
  // SSO). Sample assets still get seeded here regardless - the owner's own
  // starter project, created lazily on their first real login
  // (seedSampleProjectContent in server/http/routes/auth-session.ts),
  // references these same demo images, so skipping this too would just
  // trade one broken-image cause for another.
  if (runtimeConfig.deploymentMode === "commercial") {
    if (force) {
      await wipeSeedData();
      console.log("Commercial database reset complete; no demo data created.");
    }
    if (process.env.NODE_ENV === "development") {
      await seedConfiguredAdmin();
    }
    const sampleFingerprint = state
      ? await schemaFingerprint([runtimeConfig.assets.provider, runtimeConfig.sampleAssetsBaseUrl, ...Object.values(SAMPLE_ASSETS).map((asset) => asset.objectKey)])
      : "";
    if (force || state?.get("sample-assets") !== sampleFingerprint) {
      const missing = await seedSampleAssets({ force: false }).catch((error) => {
        console.warn(
          "Sample asset seeding failed; the owner's first-login starter project may be missing images.",
          error,
        );
        return -1;
      });
      // Only remember a fully complete pass, so a missing or failed image is retried next start.
      if (state && missing === 0) await saveD1State("sample-assets", sampleFingerprint);
    }
    return;
  }

  const needsSeed = await shouldSeed(force);

  if (needsSeed) {
    await seedDatabase({ force });
  } else {
    await seedSampleAssets({ force: false });
    await seedDemoCredentials();
  }
  if (process.env.NODE_ENV === "development") {
    await seedConfiguredAdmin();
    await seedConfiguredAdminDemo();
  }
}
