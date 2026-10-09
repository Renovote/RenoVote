import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test, vi } from "vitest";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-reset-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.DB_FORCE_RESEED = "false";
process.env.SEED_ADMIN_EMAIL = "local-owner@example.test";
process.env.SEED_ADMIN_PASSWORD = "local-test-password";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

test("commercial clean removes existing accounts and projects without adding demo data", async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  const { db } = await import("../../server/db");
  const { users, addresses, projects, authAccounts, authSessions } = await import("../../server/database/schema");
  await bootstrapDatabase({ skipSeed: true });
  await db.insert(users).values({ id: "owner", email: "owner@example.test", name: "Owner" });
  await db.insert(addresses).values({ id: "address", userId: "owner", name: "Home", street: "1 Main St", city: "City", state: "State", zipCode: "00000" });
  await db.insert(projects).values({ id: "project", addressId: "address", ownerId: "owner", name: "Existing project" });

  await bootstrapDatabase();
  expect(await db.select().from(projects)).toHaveLength(1);

  process.env.DB_FORCE_RESEED = "true";
  await bootstrapDatabase();
  for (const table of [users, addresses, projects, authAccounts, authSessions]) {
    expect(await db.select().from(table)).toEqual([]);
  }
});


test("local startup and clean provision the configured login with only the example project", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  const { db } = await import("../../server/db");
  const { users, projects } = await import("../../server/database/schema");
  const { auth } = await import("../../server/auth");
  try {
    for (const forceSeed of [false, false, true]) {
      await bootstrapDatabase({ forceSeed });
      const response = await auth.api.signInEmail({
        body: { email: "local-owner@example.test", password: "local-test-password" },
        asResponse: true,
      });
      expect(response.status).toBe(200);
      const cookies = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
      const { createApp } = await import("../../server/http/app");
      const profile = await createApp().request("/api/auth/user", { headers: { cookie: cookies } });
      expect(profile.status).toBe(200);
      expect(await db.select().from(users)).toHaveLength(1);
      // A new account gets the practice address and nothing from the demo data.
      expect((await db.select().from(projects)).map((project) => project.name)).toEqual(["Example: Kitchen Refresh"]);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});
