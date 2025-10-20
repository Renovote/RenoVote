import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, connections } from "./db";
import { seedDatabase } from "../sql/seed";
import { seedSampleAssets } from "../sql/seed-assets";
import { users, projects } from "@shared/drizzle-schema";
import { eq } from "drizzle-orm";

async function applySchema() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const schemaPath = path.resolve(__dirname, "../sql/schema.sql");
  const sqlText = await readFile(schemaPath, "utf-8");

  const statements = sqlText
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
    "ALTER TABLE addresses ADD COLUMN floorplan_url TEXT",
    "ALTER TABLE projects ADD COLUMN use_address_floorplan INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE projects ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE floorplan_rooms ADD COLUMN address_id TEXT",
    "ALTER TABLE floorplan_rooms ADD COLUMN x REAL",
    "ALTER TABLE floorplan_rooms ADD COLUMN y REAL",
    "ALTER TABLE floorplan_rooms ADD COLUMN polygon TEXT",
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
    "ALTER TABLE addresses ADD COLUMN IF NOT EXISTS floorplan_url TEXT",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS use_address_floorplan BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS address_id TEXT",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS x DOUBLE PRECISION",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS y DOUBLE PRECISION",
    "ALTER TABLE floorplan_rooms ADD COLUMN IF NOT EXISTS polygon TEXT",
  ];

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
    await connections.libsql.execute(
      "UPDATE published_versions SET phases = COALESCE(phases, '[]'), tasks = COALESCE(tasks, '[]'), ideas = COALESCE(ideas, '[]'), visibility_settings = COALESCE(visibility_settings, '{}'), phase_overrides = COALESCE(phase_overrides, '{}'), task_overrides = COALESCE(task_overrides, '{}'), idea_overrides = COALESCE(idea_overrides, '{}'), is_snapshot = COALESCE(is_snapshot, 0), is_latest_published = COALESCE(is_latest_published, 0), version_number = COALESCE(version_number, 1)",
    );
    await connections.libsql.execute(
      "UPDATE users SET name = COALESCE(name, 'User'), email_verified = COALESCE(email_verified, 0)",
    );
    await connections.libsql.execute(
      "UPDATE project_invitations SET role = COALESCE(role, 'viewer')",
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
  } else if (connections.pgPool) {
    for (const statement of statements) {
      await connections.pgPool.query(statement);
    }
    for (const alter of postgresAlterStatements) {
      await connections.pgPool.query(alter);
    }
    await connections.pgPool.query(
      "UPDATE published_versions SET phases = COALESCE(phases, '[]'::jsonb), tasks = COALESCE(tasks, '[]'::jsonb), ideas = COALESCE(ideas, '[]'::jsonb), visibility_settings = COALESCE(visibility_settings, '{}'::jsonb), phase_overrides = COALESCE(phase_overrides, '{}'::jsonb), task_overrides = COALESCE(task_overrides, '{}'::jsonb), idea_overrides = COALESCE(idea_overrides, '{}'::jsonb), is_snapshot = COALESCE(is_snapshot, FALSE), is_latest_published = COALESCE(is_latest_published, FALSE), version_number = COALESCE(version_number, 1)",
    );
    await connections.pgPool.query(
      "UPDATE users SET name = COALESCE(name, 'User'), email_verified = COALESCE(email_verified, FALSE)",
    );
    await connections.pgPool.query(
      "UPDATE project_invitations SET role = COALESCE(role, 'viewer')",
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
}

async function shouldSeed(force: boolean) {
  if (force) {
    return true;
  }

  const existingUser = await db.query.users.findFirst({
    columns: { id: true },
    where: eq(users.id, process.env.DEFAULT_USER_ID ?? "demo-user"),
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
  await applySchema();

  if (options.skipSeed) {
    return;
  }

  const envForce = process.env.DB_FORCE_RESEED === "true";
  const force = options.forceSeed ?? envForce;
  const needsSeed = await shouldSeed(force);

  if (needsSeed) {
    await seedDatabase({ force });
  } else {
    await seedSampleAssets({ force: false });
  }
}

if (process.argv[1] === import.meta.filename) {
  bootstrapDatabase()
    .then(() => {
      console.log("Database bootstrap completed.");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Database bootstrap failed:", error);
      process.exit(1);
    });
}
