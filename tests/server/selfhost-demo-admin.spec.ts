import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-admin-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "selfhost";
process.env.NODE_ENV = "development";
process.env.DB_FORCE_RESEED = "false";
process.env.SEED_ADMIN_EMAIL = "local-owner@example.test";
process.env.SEED_ADMIN_PASSWORD = "local-test-password";
process.env.SEED_DEMO_PASSWORD = "demo-test-password";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

test("explicit demo mode gives the configured local admin a sample project without duplicating it", { timeout: 30_000 }, async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  const { db } = await import("../../server/db");
  const { storage } = await import("../../server/storage");
  const { auth } = await import("../../server/auth");
  const { createApp } = await import("../../server/http/app");
  const { seedConfiguredAdmin } = await import("../../sql/seed");
  const { users, projects, phases, addresses } = await import("../../server/database/schema");

  await bootstrapDatabase({ skipSeed: true });
  await seedConfiguredAdmin();
  const [existingAdmin] = await db.select().from(users).where(eq(users.email, "local-owner@example.test"));
  await db.insert(addresses).values({
    id: "existing-private-address", userId: existingAdmin.id, name: "Default Address",
    street: "1 Main St", city: "City", state: "State", zipCode: "00000",
    isDefault: true, isPublic: false,
  });

  await bootstrapDatabase();
  const [admin] = await db.select().from(users).where(eq(users.email, "local-owner@example.test"));
  expect(admin).toBeDefined();
  const adminProjects = await storage.getAllUserProjects(admin.id);
  expect(adminProjects).toHaveLength(1);
  expect(adminProjects[0].name).toBe("Sample Renovation Project");
  expect(await db.select().from(phases).where(eq(phases.projectId, adminProjects[0].id))).not.toHaveLength(0);
  const [address] = await db.select().from(addresses).where(eq(addresses.userId, admin.id));
  expect(address.isPublic).toBeFalsy();
  expect(adminProjects[0].isPublic).toBeFalsy();

  const signIn = await auth.api.signInEmail({
    body: { email: "local-owner@example.test", password: "local-test-password" },
    asResponse: true,
  });
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const response = await createApp().request(`/api/projects?addressId=${address.id}`, { headers: { cookie } });
  expect(response.status).toBe(200);
  expect((await response.json()).map((project: { id: string }) => project.id)).toEqual([adminProjects[0].id]);

  await bootstrapDatabase();
  expect(await storage.getAllUserProjects(admin.id)).toHaveLength(1);
  expect(await db.select().from(projects)).toHaveLength(2); // admin and demo accounts each have one
});
