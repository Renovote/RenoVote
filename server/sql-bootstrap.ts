import schemaSql from "../sql/schema.sql?raw";
import { db, connections } from "./db";
import { isDemoSeedComplete, seedDatabase, seedDemoCredentials, seedConfiguredAdmin, seedConfiguredAdminDemo, wipeSeedData } from "../sql/seed";
import { seedSampleAssets } from "../sql/seed-assets";
import { SAMPLE_ASSETS } from "../sql/demo-assets";
import { getEntitlements } from "./entitlements";
import { users, projects, ideaScores, dataMigrations } from "@database/schema";
import { decisionStorage } from "./decision-storage";
import { eq } from "drizzle-orm";
import { isDemoProfile, nonEmpty, runtimeConfig } from "./config/runtime";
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
        show_renovote_credit INTEGER NOT NULL DEFAULT 1,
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
    // The draft-snapshot routes have always written a description; the SQLite table never had the column.
    "ALTER TABLE draft_snapshots ADD COLUMN description TEXT",
    "ALTER TABLE mcp_audit_log ADD COLUMN source TEXT NOT NULL DEFAULT 'token'",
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
    "ALTER TABLE projects ADD COLUMN contingency_percent REAL",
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
    "ALTER TABLE project_visibility_settings ADD COLUMN show_renovote_credit INTEGER NOT NULL DEFAULT 1",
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
    "ALTER TABLE featured_items ADD COLUMN purchase_status TEXT NOT NULL DEFAULT 'considering'",
    "ALTER TABLE featured_items ADD COLUMN ordered_at TEXT",
    "ALTER TABLE featured_items ADD COLUMN delivered_at TEXT",
    "ALTER TABLE featured_items ADD COLUMN installed_at TEXT",
    "ALTER TABLE featured_items ADD COLUMN lead_time_days INTEGER",
    "ALTER TABLE featured_items ADD COLUMN dimensions TEXT",
    "ALTER TABLE featured_items ADD COLUMN finish TEXT",
    "ALTER TABLE featured_items ADD COLUMN material TEXT",
    "ALTER TABLE featured_items ADD COLUMN warranty_note TEXT",
    "ALTER TABLE featured_items ADD COLUMN return_policy TEXT",
    "ALTER TABLE featured_items ADD COLUMN batch_note TEXT",
    "ALTER TABLE featured_items ADD COLUMN spare_quantity INTEGER",
    "ALTER TABLE featured_items ADD COLUMN receipt_url TEXT",
    "ALTER TABLE users ADD COLUMN preferred_currency TEXT NOT NULL DEFAULT 'USD'",
    "ALTER TABLE users ADD COLUMN image_compression INTEGER",
    "ALTER TABLE users ADD COLUMN example_seeded_at TEXT",
    "ALTER TABLE projects ADD COLUMN is_example INTEGER NOT NULL DEFAULT 0",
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
    "ALTER TABLE ideas ADD COLUMN kind TEXT NOT NULL DEFAULT 'idea'",
    `CREATE TABLE IF NOT EXISTS entitlement_reconciliations (
      id TEXT PRIMARY KEY, archived_project_ids TEXT NOT NULL, unpublished_project_ids TEXT NOT NULL,
      archived_items TEXT NOT NULL, acknowledged_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), project_id TEXT NOT NULL,
      name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, created_by_id TEXT,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE (project_id, name)
    )`,
    `CREATE TABLE IF NOT EXISTS idea_categories (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), idea_id TEXT NOT NULL, category_id TEXT NOT NULL,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
      UNIQUE (idea_id, category_id)
    )`,
    `CREATE TABLE IF NOT EXISTS idea_rooms (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), idea_id TEXT NOT NULL, room_id TEXT NOT NULL,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES floorplan_rooms(id) ON DELETE CASCADE,
      UNIQUE (idea_id, room_id)
    )`,
    `CREATE TABLE IF NOT EXISTS idea_scores (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), idea_id TEXT NOT NULL, user_id TEXT NOT NULL,
      score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (idea_id, user_id)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_idea_scores_idea_id ON idea_scores(idea_id)",
    "CREATE INDEX IF NOT EXISTS idx_idea_categories_category_id ON idea_categories(category_id)",
    "CREATE INDEX IF NOT EXISTS idx_idea_rooms_room_id ON idea_rooms(room_id)",
    `CREATE TABLE IF NOT EXISTS data_migrations (
      id TEXT PRIMARY KEY, applied_at TEXT DEFAULT (CURRENT_TIMESTAMP)
    )`,
    `CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), project_id TEXT NOT NULL,
      title TEXT NOT NULL, description TEXT, kind TEXT NOT NULL DEFAULT 'choice', room_id TEXT, status TEXT NOT NULL DEFAULT 'collecting',
      current_round INTEGER NOT NULL DEFAULT 0, current_cycle INTEGER NOT NULL DEFAULT 1,
      settings TEXT NOT NULL DEFAULT '{}', due_at TEXT, outcome_mode TEXT, decided_at TEXT,
      decided_by_user_id TEXT, version INTEGER NOT NULL DEFAULT 1, created_by_id TEXT,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (decided_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (room_id) REFERENCES floorplan_rooms(id) ON DELETE SET NULL
    )`,
    "CREATE INDEX IF NOT EXISTS idx_decisions_project_id ON decisions(project_id)",
    "ALTER TABLE decisions ADD COLUMN kind TEXT NOT NULL DEFAULT 'choice'",
    "ALTER TABLE decisions ADD COLUMN room_id TEXT REFERENCES floorplan_rooms(id) ON DELETE SET NULL",
    `CREATE TABLE IF NOT EXISTS decision_slots (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), decision_id TEXT NOT NULL,
      name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, weight REAL NOT NULL DEFAULT 1,
      FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS decision_slot_ideas (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), slot_id TEXT NOT NULL, idea_id TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'candidate', declined_in_round INTEGER, decline_reason TEXT, added_by_id TEXT,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (slot_id) REFERENCES decision_slots(id) ON DELETE CASCADE,
      FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
      FOREIGN KEY (added_by_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE (slot_id, idea_id)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_decision_slot_ideas_idea_id ON decision_slot_ideas(idea_id)",
    `CREATE TABLE IF NOT EXISTS decision_rounds (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), decision_id TEXT NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1, number INTEGER NOT NULL, method TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT 'ideas', status TEXT NOT NULL DEFAULT 'open',
      opened_at TEXT DEFAULT (CURRENT_TIMESTAMP), closes_at TEXT, closed_at TEXT, close_reason TEXT,
      closed_by_user_id TEXT, result TEXT,
      FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE,
      FOREIGN KEY (closed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE (decision_id, cycle, number)
    )`,
    `CREATE TABLE IF NOT EXISTS voter_identities (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), kind TEXT NOT NULL DEFAULT 'member',
      user_id TEXT UNIQUE, upstream_subject TEXT, display_name TEXT, email TEXT, metadata TEXT,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS decision_voters (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), decision_id TEXT NOT NULL,
      voter_identity_id TEXT NOT NULL, pool TEXT NOT NULL DEFAULT 'household', required INTEGER NOT NULL DEFAULT 1,
      invited_at TEXT DEFAULT (CURRENT_TIMESTAMP), last_reminder_at TEXT,
      FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE,
      FOREIGN KEY (voter_identity_id) REFERENCES voter_identities(id) ON DELETE CASCADE,
      UNIQUE (decision_id, voter_identity_id)
    )`,
    `CREATE TABLE IF NOT EXISTS ballots (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), round_id TEXT NOT NULL, voter_identity_id TEXT NOT NULL,
      slot_idea_id TEXT, combination_key TEXT, value INTEGER NOT NULL CHECK (value BETWEEN -2 AND 10),
      pool TEXT NOT NULL DEFAULT 'household', is_late INTEGER NOT NULL DEFAULT 0, is_seeded INTEGER NOT NULL DEFAULT 0,
      invalidated_at TEXT, invalidated_by_id TEXT, metadata TEXT,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (round_id) REFERENCES decision_rounds(id) ON DELETE CASCADE,
      FOREIGN KEY (voter_identity_id) REFERENCES voter_identities(id) ON DELETE CASCADE,
      FOREIGN KEY (slot_idea_id) REFERENCES decision_slot_ideas(id) ON DELETE CASCADE,
      FOREIGN KEY (invalidated_by_id) REFERENCES users(id) ON DELETE SET NULL,
      CHECK ((slot_idea_id IS NULL) <> (combination_key IS NULL)),
      UNIQUE (round_id, voter_identity_id, slot_idea_id),
      UNIQUE (round_id, voter_identity_id, combination_key)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_ballots_round_id ON ballots(round_id)",
    `CREATE TABLE IF NOT EXISTS ballot_submissions (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), round_id TEXT NOT NULL, voter_identity_id TEXT NOT NULL,
      submitted_at TEXT DEFAULT (CURRENT_TIMESTAMP), is_late INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (round_id) REFERENCES decision_rounds(id) ON DELETE CASCADE,
      FOREIGN KEY (voter_identity_id) REFERENCES voter_identities(id) ON DELETE CASCADE,
      UNIQUE (round_id, voter_identity_id)
    )`,
    `CREATE TABLE IF NOT EXISTS decision_events (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), decision_id TEXT NOT NULL, type TEXT NOT NULL,
      actor_user_id TEXT, payload TEXT, created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    "CREATE INDEX IF NOT EXISTS idx_decision_events_decision_id ON decision_events(decision_id)",
    `CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), decision_id TEXT, slot_id TEXT, idea_id TEXT, task_id TEXT,
      snapshot TEXT NOT NULL DEFAULT '{}', created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
      FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE SET NULL,
      FOREIGN KEY (slot_id) REFERENCES decision_slots(id) ON DELETE SET NULL,
      FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE SET NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
    )`,
    "CREATE INDEX IF NOT EXISTS idx_promotions_task_id ON promotions(task_id)",
    "CREATE INDEX IF NOT EXISTS idx_promotions_decision_id ON promotions(decision_id)",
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
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS contingency_percent NUMERIC(5,2)",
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
    "ALTER TABLE project_visibility_settings ADD COLUMN IF NOT EXISTS show_renovote_credit BOOLEAN NOT NULL DEFAULT TRUE",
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
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS purchase_status VARCHAR(15) NOT NULL DEFAULT 'considering'",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS ordered_at TIMESTAMP",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS installed_at TIMESTAMP",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS lead_time_days INTEGER",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS dimensions TEXT",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS finish TEXT",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS material TEXT",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS warranty_note TEXT",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS return_policy TEXT",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS batch_note TEXT",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS spare_quantity INTEGER",
    "ALTER TABLE featured_items ADD COLUMN IF NOT EXISTS receipt_url TEXT",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_currency VARCHAR(3) NOT NULL DEFAULT 'USD'",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS image_compression BOOLEAN",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS example_seeded_at TIMESTAMP",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_example BOOLEAN NOT NULL DEFAULT FALSE",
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
    "ALTER TABLE ideas ADD COLUMN IF NOT EXISTS kind VARCHAR(15) NOT NULL DEFAULT 'idea'",
    `CREATE TABLE IF NOT EXISTS entitlement_reconciliations (
      id TEXT PRIMARY KEY, archived_project_ids JSONB NOT NULL, unpublished_project_ids JSONB NOT NULL,
      archived_items JSONB NOT NULL, acknowledged_at TIMESTAMP, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name VARCHAR(100) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (project_id, name)
    )`,
    `CREATE TABLE IF NOT EXISTS idea_categories (
      id TEXT PRIMARY KEY, idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (idea_id, category_id)
    )`,
    `CREATE TABLE IF NOT EXISTS idea_rooms (
      id TEXT PRIMARY KEY, idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
      room_id TEXT NOT NULL REFERENCES floorplan_rooms(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (idea_id, room_id)
    )`,
    `CREATE TABLE IF NOT EXISTS idea_scores (
      id TEXT PRIMARY KEY, idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (idea_id, user_id)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_idea_scores_idea_id ON idea_scores(idea_id)",
    "CREATE INDEX IF NOT EXISTS idx_idea_categories_category_id ON idea_categories(category_id)",
    "CREATE INDEX IF NOT EXISTS idx_idea_rooms_room_id ON idea_rooms(room_id)",
    `CREATE TABLE IF NOT EXISTS data_migrations (
      id TEXT PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL, description TEXT, kind VARCHAR(15) NOT NULL DEFAULT 'choice',
      room_id TEXT REFERENCES floorplan_rooms(id) ON DELETE SET NULL, status VARCHAR(20) NOT NULL DEFAULT 'collecting',
      current_round INTEGER NOT NULL DEFAULT 0, current_cycle INTEGER NOT NULL DEFAULT 1,
      settings JSONB NOT NULL DEFAULT '{}'::jsonb, due_at TIMESTAMP, outcome_mode VARCHAR(20), decided_at TIMESTAMP,
      decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL, version INTEGER NOT NULL DEFAULT 1,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    "CREATE INDEX IF NOT EXISTS idx_decisions_project_id ON decisions(project_id)",
    "ALTER TABLE decisions ADD COLUMN IF NOT EXISTS kind VARCHAR(15) NOT NULL DEFAULT 'choice'",
    "ALTER TABLE decisions ADD COLUMN IF NOT EXISTS room_id TEXT REFERENCES floorplan_rooms(id) ON DELETE SET NULL",
    `CREATE TABLE IF NOT EXISTS decision_slots (
      id TEXT PRIMARY KEY, decision_id TEXT NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
      name VARCHAR(100) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, weight REAL NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS decision_slot_ideas (
      id TEXT PRIMARY KEY, slot_id TEXT NOT NULL REFERENCES decision_slots(id) ON DELETE CASCADE,
      idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE, state VARCHAR(20) NOT NULL DEFAULT 'candidate',
      declined_in_round INTEGER, decline_reason JSONB, added_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (slot_id, idea_id)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_decision_slot_ideas_idea_id ON decision_slot_ideas(idea_id)",
    `CREATE TABLE IF NOT EXISTS decision_rounds (
      id TEXT PRIMARY KEY, decision_id TEXT NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
      cycle INTEGER NOT NULL DEFAULT 1, number INTEGER NOT NULL, method VARCHAR(10) NOT NULL,
      target VARCHAR(15) NOT NULL DEFAULT 'ideas', status VARCHAR(10) NOT NULL DEFAULT 'open',
      opened_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, closes_at TIMESTAMP, closed_at TIMESTAMP, close_reason VARCHAR(15),
      closed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL, result JSONB,
      UNIQUE (decision_id, cycle, number)
    )`,
    `CREATE TABLE IF NOT EXISTS voter_identities (
      id TEXT PRIMARY KEY, kind VARCHAR(15) NOT NULL DEFAULT 'member',
      user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL, upstream_subject VARCHAR(255),
      display_name VARCHAR(255), email VARCHAR(255), metadata JSONB, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS decision_voters (
      id TEXT PRIMARY KEY, decision_id TEXT NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
      voter_identity_id TEXT NOT NULL REFERENCES voter_identities(id) ON DELETE CASCADE,
      pool VARCHAR(15) NOT NULL DEFAULT 'household', required BOOLEAN NOT NULL DEFAULT TRUE,
      invited_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, last_reminder_at TIMESTAMP,
      UNIQUE (decision_id, voter_identity_id)
    )`,
    `CREATE TABLE IF NOT EXISTS ballots (
      id TEXT PRIMARY KEY, round_id TEXT NOT NULL REFERENCES decision_rounds(id) ON DELETE CASCADE,
      voter_identity_id TEXT NOT NULL REFERENCES voter_identities(id) ON DELETE CASCADE,
      slot_idea_id TEXT REFERENCES decision_slot_ideas(id) ON DELETE CASCADE, combination_key TEXT,
      value INTEGER NOT NULL CHECK (value BETWEEN -2 AND 10), pool VARCHAR(15) NOT NULL DEFAULT 'household',
      is_late BOOLEAN NOT NULL DEFAULT FALSE, is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
      invalidated_at TIMESTAMP, invalidated_by_id TEXT REFERENCES users(id) ON DELETE SET NULL, metadata JSONB,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CHECK ((slot_idea_id IS NULL) <> (combination_key IS NULL)),
      UNIQUE (round_id, voter_identity_id, slot_idea_id),
      UNIQUE (round_id, voter_identity_id, combination_key)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_ballots_round_id ON ballots(round_id)",
    `CREATE TABLE IF NOT EXISTS ballot_submissions (
      id TEXT PRIMARY KEY, round_id TEXT NOT NULL REFERENCES decision_rounds(id) ON DELETE CASCADE,
      voter_identity_id TEXT NOT NULL REFERENCES voter_identities(id) ON DELETE CASCADE,
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, is_late BOOLEAN NOT NULL DEFAULT FALSE,
      UNIQUE (round_id, voter_identity_id)
    )`,
    `CREATE TABLE IF NOT EXISTS decision_events (
      id TEXT PRIMARY KEY, decision_id TEXT NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
      type VARCHAR(30) NOT NULL, actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      payload JSONB, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    "CREATE INDEX IF NOT EXISTS idx_decision_events_decision_id ON decision_events(decision_id)",
    `CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY, decision_id TEXT REFERENCES decisions(id) ON DELETE SET NULL,
      slot_id TEXT REFERENCES decision_slots(id) ON DELETE SET NULL, idea_id TEXT REFERENCES ideas(id) ON DELETE SET NULL,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL, snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    "CREATE INDEX IF NOT EXISTS idx_promotions_task_id ON promotions(task_id)",
    "CREATE INDEX IF NOT EXISTS idx_promotions_decision_id ON promotions(decision_id)",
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

  await runLegacyDataMigrations();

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

// ---------------------------------------------------------------------------
// One-time data migrations from the pre-decisions model. Each is guarded by a
// marker row so it runs exactly once, reads the old tables and columns with raw
// SQL (they are no longer in the Drizzle schema), and is safe on a fresh database
// where they never existed.
// ---------------------------------------------------------------------------

async function rawQuery(sqlText: string): Promise<Array<Record<string, unknown>>> {
  if (connections.libsql || connections.d1) {
    return (await execSqliteFamily(sqlText)).rows as Array<Record<string, unknown>>;
  }
  if (connections.pgPool) {
    return (await connections.pgPool.query(sqlText)).rows;
  }
  throw new Error("Database connection not initialised.");
}

async function legacyTableExists(table: string): Promise<boolean> {
  const rows = connections.pgPool
    ? await rawQuery(`SELECT 1 AS found FROM information_schema.tables WHERE table_name = '${table}' AND table_schema = current_schema()`)
    : await rawQuery(`SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = '${table}'`);
  return rows.length > 0;
}

async function legacyColumnExists(table: string, column: string): Promise<boolean> {
  if (connections.pgPool) {
    const rows = await rawQuery(
      `SELECT 1 AS found FROM information_schema.columns WHERE table_name = '${table}' AND column_name = '${column}' AND table_schema = current_schema()`,
    );
    return rows.length > 0;
  }
  return sqliteTableHasColumn(table, column);
}

const markerApplied = async (id: string) => (await db.select().from(dataMigrations).where(eq(dataMigrations.id, id)).limit(1)).length > 0;
const markApplied = (id: string) => db.insert(dataMigrations).values({ id }).onConflictDoNothing();

const IDEA_SCORES_FROM_VOTES = "idea_scores_from_votes";
const IDEA_LINKS_TO_DECISIONS = "ideas_task_links_to_decisions";

/**
 * Legacy +1/-1 votes become 1-10 scores once: a thumbs up is an 8 and a thumbs
 * down a 3, which keeps the order without pretending to precision. The marker
 * makes this run exactly once, so a score a person later deletes is never
 * resurrected. The old `votes` table is dropped afterwards.
 */
export async function backfillIdeaScoresFromVotes(): Promise<void> {
  const hasVotes = await legacyTableExists("votes");
  if (await markerApplied(IDEA_SCORES_FROM_VOTES)) {
    // Already converted by an earlier start; just make sure the leftover table is gone.
    if (hasVotes) await rawQuery("DROP TABLE votes");
    return;
  }
  if (hasVotes) {
    const legacy = await rawQuery("SELECT idea_id, user_id, value FROM votes");
    const rows = legacy.map((vote) => ({ ideaId: String(vote.idea_id), userId: String(vote.user_id), score: Number(vote.value) > 0 ? 8 : 3 }));
    for (let index = 0; index < rows.length; index += 50) {
      await db.insert(ideaScores).values(rows.slice(index, index + 50)).onConflictDoNothing();
    }
  }
  await markApplied(IDEA_SCORES_FROM_VOTES);
  if (hasVotes) await rawQuery("DROP TABLE votes");
}

const LEGACY_WON_STATUSES = new Set(["approved", "in_progress", "in-progress", "completed"]);

/**
 * An idea used to belong to one task through `ideas.task_id`. Now an idea reaches a
 * task only through a decision, so each idea that was approved or in progress under
 * a task becomes an already-decided decision whose promotion keeps that task. Ideas
 * that were only pending or rejected simply lose the link. The legacy columns are
 * then emptied (SQLite cannot drop a column that carries a foreign key without
 * rebuilding the table) or, on Postgres, dropped.
 */
export async function migrateIdeaLinksToDecisions(): Promise<void> {
  if (await markerApplied(IDEA_LINKS_TO_DECISIONS)) return;
  if (await legacyColumnExists("ideas", "task_id")) {
    const hasStatus = await legacyColumnExists("ideas", "status");
    const rows = await rawQuery(
      `SELECT id, project_id, task_id, ${hasStatus ? "status" : "'approved' AS status"}, created_by_id, title FROM ideas WHERE task_id IS NOT NULL`,
    );
    for (const row of rows) {
      if (!LEGACY_WON_STATUSES.has(String(row.status ?? "").toLowerCase())) continue;
      await decisionStorage.createDecidedDecision({
        projectId: String(row.project_id),
        title: String(row.title),
        ideaId: String(row.id),
        taskId: String(row.task_id),
        createdById: row.created_by_id ? String(row.created_by_id) : null,
        snapshot: await decisionStorage.buildIdeaSnapshot(String(row.id), "Choice"),
      });
    }
    await rawQuery("UPDATE ideas SET task_id = NULL WHERE task_id IS NOT NULL");
    if (connections.pgPool) {
      await rawQuery("ALTER TABLE ideas DROP COLUMN IF EXISTS task_id");
      await rawQuery("ALTER TABLE ideas DROP COLUMN IF EXISTS status");
    }
  }
  await markApplied(IDEA_LINKS_TO_DECISIONS);
}

const PURCHASE_STATUS_FROM_PAID = "purchase_status_from_paid_price";

/** A product that already has a price paid has been bought, so it starts at "ordered" rather than "considering". */
export async function backfillPurchaseStatus(): Promise<void> {
  if (await markerApplied(PURCHASE_STATUS_FROM_PAID)) return;
  await rawQuery("UPDATE featured_items SET purchase_status = 'ordered' WHERE purchased_price IS NOT NULL AND purchase_status = 'considering'");
  await markApplied(PURCHASE_STATUS_FROM_PAID);
}

async function runLegacyDataMigrations(): Promise<void> {
  await migrateIdeaLinksToDecisions();
  await backfillIdeaScoresFromVotes();
  await backfillPurchaseStatus();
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
  //
  // The demo workspace is the exception (SEED_PROFILE=demo): it is the demo, so
  // it falls through to the same seeding a self-hosted install gets, the demo
  // accounts and the sample renovation, and starts from them again after each
  // scheduled reset (see the control plane's demo reset).
  if (runtimeConfig.deploymentMode === "commercial" && !isDemoProfile) {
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

  const firstSeed = await shouldSeed(force);

  if (firstSeed) {
    await seedDatabase({ force });
  } else {
    // The demo workspace also finishes a seed that was cut short or failed
    // part-way (see isDemoSeedComplete). seedDatabase leaves what is already
    // there alone, so running it again only fills in what is missing.
    //
    // A repair must never be the thing that takes the demo down: it is running
    // on a workspace that is already serving. If it fails, say so and carry on
    // with what is there, as before, rather than failing every request.
    let repaired = false;
    if (isDemoProfile) {
      try {
        if (!(await isDemoSeedComplete())) {
          await seedDatabase({ force: false });
          repaired = true;
        }
      } catch (error) {
        console.error("[demo] could not finish seeding the demo; serving what is there", error);
      }
    }
    if (!repaired) {
      await seedSampleAssets({ force: false });
      await seedDemoCredentials();
    }
  }
  if (process.env.NODE_ENV === "development") {
    await seedConfiguredAdmin();
    await seedConfiguredAdminDemo();
  }
}
