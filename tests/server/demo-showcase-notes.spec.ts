import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-notes-"));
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
let notesModule: typeof import("../../server/demoShowcaseNotes");
let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };

beforeAll(async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  dbm = await import("../../server/db");
  schema = await import("../../server/database/schema");
  notesModule = await import("../../server/demoShowcaseNotes");
  const { createApp } = await import("../../server/http/app");
  app = createApp();
  await bootstrapDatabase();
});
afterAll(async () => {
  dbm?.connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

const sharedProject = async () => (await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, "demo-user")))[0];

describe("the demo's sample notes", () => {
  it("are stored on the demo project and use every attachment style", async () => {
    const notes = (await sharedProject()).showcaseCopy?.notes ?? [];
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(new Set(notes.map((note) => note.attachment))).toEqual(new Set(["pin", "magnet", "tape"]));
  });

  it("appear on the public page", async () => {
    const project = await sharedProject();
    const body = await (await app.request(`http://localhost:5015/api/showcase/${project.id}`)).json();
    const attachments = new Set((body.showcaseCopy.notes as Array<{ attachment: string }>).map((note) => note.attachment));
    expect(attachments).toEqual(new Set(["pin", "magnet", "tape"]));
  });

  it("are not added twice, and do not overwrite notes that exist", async () => {
    const project = await sharedProject();
    expect(await notesModule.applyDemoShowcaseNotes(dbm.db, project.id)).toBe(false);
    expect((await sharedProject()).showcaseCopy?.notes).toHaveLength(project.showcaseCopy?.notes?.length ?? 0);
  });

  it("leave out a note whose card is missing", () => {
    const notes = notesModule.buildDemoShowcaseNotes({ ideas: [], tasks: [] });
    expect(notes.map((note) => note.anchor).sort()).toEqual(["canvas:showcase", "section:before-after", "section:hero"]);
  });
});
