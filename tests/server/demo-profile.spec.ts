import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

// A commercial workspace running as the public demo: the control plane sets
// SEED_PROFILE=demo on the one it keeps for that.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-profile-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.SEED_PROFILE = "demo";
process.env.NODE_ENV = "test";
process.env.DB_FORCE_RESEED = "false";
process.env.SEED_DEMO_PASSWORD = "demo-test-password";
process.env.BASE_URL = "http://localhost:5002";
process.env.BETTER_AUTH_URL = "http://localhost:5002";

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

test("a demo workspace starts with the demo data, not the beginner starter", { timeout: 30_000 }, async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  const { db } = await import("../../server/db");
  const { storage } = await import("../../server/storage");
  const { shouldSeedExampleAddress, EXAMPLE_ADDRESS_NAME, EXAMPLE_PROJECT_NAME } = await import("../../server/exampleProject");
  const { users, addresses, projects } = await import("../../server/database/schema");

  await bootstrapDatabase();

  // The demo accounts and the richer sample renovation, which a default
  // commercial workspace deliberately never gets.
  const [demoUser] = await db.select().from(users).where(eq(users.email, "demo@example.com"));
  expect(demoUser).toBeDefined();
  const demoProjects = await storage.getAllUserProjects(demoUser.id);
  expect(demoProjects.map((project) => project.name)).toContain("Maple Street Kitchen Remodel");

  // None of the beginner material anywhere in the database.
  const everyAddress = await db.select().from(addresses);
  expect(everyAddress.map((address) => address.name)).not.toContain(EXAMPLE_ADDRESS_NAME);
  const everyProject = await db.select().from(projects);
  expect(everyProject.map((project) => project.name)).not.toContain(EXAMPLE_PROJECT_NAME);

  // And nobody who signs in next is given it either.
  await storage.upsertUser({ id: "visitor", email: "visitor@example.com", name: "Visitor", firstName: "Visitor", emailVerified: true });
  expect(await shouldSeedExampleAddress(db, "visitor")).toBe(false);
});

test("running the bootstrap again does not duplicate the demo data", { timeout: 30_000 }, async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  const { db } = await import("../../server/db");
  const { users, projects } = await import("../../server/database/schema");

  const before = await db.select().from(projects);
  await bootstrapDatabase();
  expect(await db.select().from(projects)).toHaveLength(before.length);
  expect(await db.select().from(users).where(eq(users.email, "demo@example.com"))).toHaveLength(1);
});
