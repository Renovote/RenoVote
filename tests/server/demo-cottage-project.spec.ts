import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-cottage-"));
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

import { and } from "drizzle-orm";

const cottageProject = async (ownerId = "demo-user") => {
  const rows = await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, ownerId));
  return rows.find((project) => project.name === "Cedar Lane Primary Bathroom");
};
const get = async (url: string) => (await app.request(`http://localhost:5015${url}`)).json();

describe("the demo's second house", () => {
  it("is a public address beside the kitchen", async () => {
    const names = (await get("/api/public-addresses")).map((address: { name: string }) => address.name);
    expect(names).toEqual(expect.arrayContaining(["Maple Street House", "Cedar Lane Cottage"]));
  });

  it("has a published showcase with its notes, phases and ideas", async () => {
    const project = (await cottageProject())!;
    const response = await app.request(`http://localhost:5015/api/showcase/${project.id}`);
    expect(response.status).toBe(200);
    expect((await response.json()).showcaseCopy.notes.length).toBeGreaterThanOrEqual(3);
    expect((await get(`/api/showcase/${project.id}/phases`)).length).toBe(4);
    expect((await get(`/api/showcase/${project.id}/ideas`)).length).toBe(6);
  });

  it("has pictures: a hero, task galleries, product images and a floorplan room", async () => {
    const project = (await cottageProject())!;
    expect(project.featuredImageUrl).toContain("cottage-hero");
    expect(project.startingImageUrl).toContain("cottage-before");
    const photos = await dbm.db.select().from(schema.taskPhotos);
    expect(photos.filter((photo) => photo.photoUrl.includes("cottage-")).length).toBeGreaterThanOrEqual(7);
    const ideas = await get(`/api/showcase/${project.id}/ideas`);
    expect(ideas.every((idea: { imageUrls: string[] }) => idea.imageUrls.length === 1)).toBe(true);
    const rooms = await dbm.db.select().from(schema.floorplanRooms).where(eq(schema.floorplanRooms.name, "Bathroom"));
    expect(rooms).toHaveLength(1);
  });

  it("is listed among the public projects", async () => {
    const names = (await get("/api/public-projects")).map((project: { name: string }) => project.name);
    expect(names).toEqual(expect.arrayContaining(["Maple Street Kitchen Remodel", "Cedar Lane Primary Bathroom"]));
  });

  it("is only seeded once", async () => {
    const { seedDemoCottage } = await import("../../sql/demo-cottage-project");
    const before = (await cottageProject())!;
    const result = await seedDemoCottage({ db: dbm.db, ownerUserId: "demo-user", collaboratorUserId: "demo-collaborator", shared: true });
    expect(result.projectId).toBe(before.id);
    const addresses = await dbm.db.select().from(schema.addresses).where(and(eq(schema.addresses.userId, "demo-user"), eq(schema.addresses.name, "Cedar Lane Cottage")));
    expect(addresses).toHaveLength(1);
  });

  it("keeps a visitor's copy private and unpublished", async () => {
    const { seedDemoSandbox } = await import("../../sql/demo-sandbox-seed");
    await seedDemoSandbox({ db: dbm.db, userId: "dv-test-copy", collaboratorUserId: "demo-collaborator" });
    const mine = await cottageProject("dv-test-copy");
    expect(mine?.isPublic).toBeFalsy();
    const published = await dbm.db.select().from(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, mine!.id));
    expect(published).toHaveLength(0);
    const names = (await get("/api/public-addresses")).map((address: { name: string }) => address.name);
    expect(names.filter((name: string) => name === "Cedar Lane Cottage")).toHaveLength(1);
  });
});
