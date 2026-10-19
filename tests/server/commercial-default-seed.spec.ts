import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

// The ordinary commercial workspace: no seed profile at all. Pins what the demo
// profile must not change for everyone else.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-commercial-default-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
delete process.env.SEED_PROFILE;
process.env.NODE_ENV = "test";
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5003";
process.env.BETTER_AUTH_URL = "http://localhost:5003";

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

test("a default commercial workspace seeds no demo data and still gets the beginner starter", { timeout: 30_000 }, async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  const { db } = await import("../../server/db");
  const { storage } = await import("../../server/storage");
  const { shouldSeedExampleAddress } = await import("../../server/exampleProject");
  const { users, projects } = await import("../../server/database/schema");

  await bootstrapDatabase();

  expect(await db.select().from(users).where(eq(users.email, "demo@example.com"))).toHaveLength(0);
  expect(await db.select().from(projects)).toHaveLength(0);

  await storage.upsertUser({ id: "owner", email: "owner@example.com", name: "Owner", firstName: "Owner", emailVerified: true });
  expect(await shouldSeedExampleAddress(db, "owner")).toBe(true);
});
