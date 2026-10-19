import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

// The public demo workspace, as the control plane runs it.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-repair-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.SEED_PROFILE = "demo";
process.env.NODE_ENV = "test";
process.env.BASE_URL = "http://localhost:5015";
process.env.BETTER_AUTH_URL = "http://localhost:5015";

let dbm: typeof import("../../server/db");
let schema: typeof import("../../server/database/schema");
let bootstrapDatabase: typeof import("../../server/sql-bootstrap").bootstrapDatabase;
let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };

beforeAll(async () => {
  ({ bootstrapDatabase } = await import("../../server/sql-bootstrap"));
  dbm = await import("../../server/db");
  schema = await import("../../server/database/schema");
  const { createApp } = await import("../../server/http/app");
  app = createApp();
  await bootstrapDatabase();
});
afterAll(async () => {
  dbm?.connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

const sharedProject = async () => (await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, "demo-user")))[0];
const showcase = async (id: string) => app.request(`http://localhost:5015/api/showcase/${id}`);
async function counts(projectId: string) {
  const rows = async (table: any, column: any) => (await dbm.db.select().from(table).where(eq(column, projectId))).length;
  return {
    phases: await rows(schema.phases, schema.phases.projectId),
    tasks: await rows(schema.tasks, schema.tasks.projectId),
    ideas: await rows(schema.ideas, schema.ideas.projectId),
    members: await rows(schema.projectMembers, schema.projectMembers.projectId),
  };
}

describe("a demo whose first start was cut short", () => {
  it("starts with everything public and published", async () => {
    const project = await sharedProject();
    expect((await showcase(project.id)).status).toBe(200);
  });

  // What the live demo looked like: the content is all there, but the last step
  // of the seed, publishing it, never ran, so the public page is empty.
  it("finishes by itself on the next start: nothing needs wiping or migrating", async () => {
    const project = await sharedProject();
    const before = await counts(project.id);
    await dbm.db.delete(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id));
    await dbm.db.delete(schema.projectVisibilitySettings).where(eq(schema.projectVisibilitySettings.projectId, project.id));
    expect((await showcase(project.id)).status, "this is the broken state: nothing public").toBe(404);

    await bootstrapDatabase();

    const page = await showcase(project.id);
    expect(page.status).toBe(200);
    const published = await dbm.db.select().from(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id));
    expect(published.filter((v: any) => v.isLatestPublished)).toHaveLength(1);
    const snapshot = published[0] as unknown as { phases: unknown[]; tasks: unknown[]; ideas: unknown[] };
    expect(snapshot.phases.length).toBeGreaterThan(0);
    expect(snapshot.tasks.length).toBeGreaterThan(0);
    expect(snapshot.ideas.length).toBeGreaterThan(0);
    // And the content it finished was not doubled up in the process.
    expect(await counts(project.id)).toEqual(before);
  });

  it("repairs a start cut off even earlier, before the content was done", async () => {
    const project = await sharedProject();
    await dbm.db.delete(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id));
    await dbm.db.delete(schema.projectVisibilitySettings).where(eq(schema.projectVisibilitySettings.projectId, project.id));
    await dbm.db.delete(schema.tasks).where(eq(schema.tasks.projectId, project.id));
    await dbm.db.delete(schema.ideas).where(eq(schema.ideas.projectId, project.id));
    await bootstrapDatabase();
    const after = await counts(project.id);
    expect(after.tasks).toBeGreaterThan(0);
    expect(after.ideas).toBeGreaterThan(0);
    expect((await showcase(project.id)).status).toBe(200);
  });

  it("leaves a complete demo alone", async () => {
    const project = await sharedProject();
    const before = await counts(project.id);
    const versions = (await dbm.db.select().from(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id))).length;
    await bootstrapDatabase();
    await bootstrapDatabase();
    expect(await counts(project.id)).toEqual(before);
    expect((await dbm.db.select().from(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id))).length).toBe(versions);
  });

  // Finishing the seed runs on a workspace that is already serving. If it fails,
  // that must cost the missing page, not the whole demo.
  it("keeps serving, and tries again next start, if finishing the seed fails", async () => {
    const project = await sharedProject();
    await dbm.db.delete(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id));
    const client = dbm.connections.libsql!;
    await client.execute("CREATE TRIGGER block_publish BEFORE INSERT ON published_versions BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(bootstrapDatabase()).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith(expect.stringContaining("could not finish seeding the demo"), expect.anything());
      // Still up, still the demo, just not published yet.
      expect((await app.request("http://localhost:5015/api/session/status")).status).toBe(200);
      expect((await showcase(project.id)).status).toBe(404);
    } finally {
      await client.execute("DROP TRIGGER block_publish");
      log.mockRestore();
    }
    await bootstrapDatabase();
    expect((await showcase(project.id)).status).toBe(200);
  });
});
