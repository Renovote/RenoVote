import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTableColumns, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let sweep: typeof import("../../server/services/asset-sweep");
let storageIndex: typeof import("../../server/storage/index");
let schema: typeof import("../../server/database/schema");
let local: typeof import("../../server/storage/local-asset-storage");

beforeAll(async () => {
  h = await startServerHarness("asset-sweep");
  sweep = await import("../../server/services/asset-sweep");
  storageIndex = await import("../../server/storage/index");
  schema = await import("../../server/database/schema");
  local = await import("../../server/storage/local-asset-storage");
});
afterAll(async () => {
  await h?.close();
});

const uuid = () => crypto.randomUUID();
const later = () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000); // everything is "old" at this time
const body = Buffer.from("x");
const exists = (key: string) => storageIndex.assetStorage.exists(key);
const putRaw = async (key: string) => storageIndex.assetStorage.put({ key, body, contentType: "image/webp" });
const record = (key: string, owners: { projectId?: string | null; addressId?: string | null } = {}) =>
  h.db.insert(schema.assetMetadata).values({ originalFilename: "f.webp", storageKey: key, mimeType: "image/webp", size: 1, assetType: "ideas", ...owners });

describe("the orphan sweep", () => {
  it("removes old files nothing owns or uses, and leaves everything else", async () => {
    const orphanRecorded = `ideas/${uuid()}-orphan.webp`;       // recorded, owner gone, unused
    const orphanLoose = `project-media/${uuid()}-loose.webp`;    // never recorded
    const usedRecorded = `ideas/${uuid()}-used.webp`;            // recorded, owner gone, but an idea shows it
    const usedLoose = `ideas/${uuid()}-used-loose.webp`;         // never recorded, but an idea shows it
    const owned = `ideas/${uuid()}-owned.webp`;                  // recorded with a live project
    const foreign = "assets/index-abc123.js";                    // the client bundle, not ours
    const sample = "images/product-oak-cabinet.webp";            // shared sample image

    for (const key of [orphanRecorded, orphanLoose, usedRecorded, usedLoose, owned, foreign, sample]) await putRaw(key);
    await record(orphanRecorded);
    await record(usedRecorded);
    await record(owned, { projectId: h.project.id, addressId: null });
    await h.storage.createIdea({ projectId: h.project.id, title: "Shows images", imageUrls: [`/assets/${usedRecorded}`, `/assets/${usedLoose}`], createdById: h.ownerId });

    // Nothing is touched while the files are young.
    const young = await sweep.sweepOrphanedAssets();
    expect(young.ownerless + young.unrecorded).toBe(0);
    expect(await exists(orphanRecorded)).toBe(true);

    const result = await sweep.sweepOrphanedAssets({ now: later() });
    expect(result.ownerless).toBe(1);
    expect(result.unrecorded).toBeGreaterThanOrEqual(1);

    expect(await exists(orphanRecorded)).toBe(false);
    expect(await exists(orphanLoose)).toBe(false);
    expect(await h.db.select().from(schema.assetMetadata)).not.toEqual(expect.arrayContaining([expect.objectContaining({ storageKey: orphanRecorded })]));
    for (const keep of [usedRecorded, usedLoose, owned, foreign, sample]) expect(await exists(keep), keep).toBe(true);
  });

  it("is a no-op the second time", async () => {
    const again = await sweep.sweepOrphanedAssets({ now: later() });
    expect(again).toMatchObject({ ownerless: 0, unrecorded: 0, failed: 0 });
  });

  it("keeps a file that a published snapshot still points at", async () => {
    const key = `ideas/${uuid()}-published.webp`;
    await putRaw(key);
    await record(key);
    const [version] = await h.db.select().from(schema.publishedVersions).limit(1);
    expect(version).toBeTruthy();
    await h.db.update(schema.publishedVersions).set({ ideas: [{ imageUrls: [`/assets/${key}`] }] as never }).where((await import("drizzle-orm")).eq(schema.publishedVersions.id, version.id));
    await sweep.sweepOrphanedAssets({ now: later() });
    expect(await exists(key)).toBe(true);
  });

  it("only runs in its daily window, once a day", async () => {
    const inWindow = new Date("2031-03-04T03:02:00Z");
    expect(await sweep.sweepOrphanedAssetsIfDue(new Date("2031-03-04T12:00:00Z"))).toBeNull();
    expect(await sweep.sweepOrphanedAssetsIfDue(inWindow)).not.toBeNull();
    expect(await sweep.sweepOrphanedAssetsIfDue(new Date("2031-03-04T03:03:00Z"))).toBeNull();
    expect(await sweep.sweepOrphanedAssetsIfDue(new Date("2031-03-05T03:01:00Z"))).not.toBeNull();
  });

  it("recognises only our own upload keys", () => {
    expect(sweep.isUploadKey(`ideas/${uuid()}-a.webp`)).toBe(true);
    expect(sweep.isUploadKey(`tasks/photos/${uuid()}-a.webp`)).toBe(true);
    expect(sweep.isUploadKey("assets/index-abc.js")).toBe(false);
    expect(sweep.isUploadKey("images/product-oak-cabinet.webp")).toBe(false);
    expect(sweep.isUploadKey("ideas/not-a-uuid-a.webp")).toBe(false);
  });
});

describe("the reference list", () => {
  // Columns that look like they might hold a stored file but cannot: external links, text, flags.
  const NOT_STORED_FILES = new Set([
    "featuredItems.sourceUrl", "affiliateLookups.cleanUrl", "affiliateLookups.affiliateUrl",
    "projectVisibilitySettings.footerInstagramUrl", "projectVisibilitySettings.footerPinterestUrl",
    "taskPhotos.photoType", "emailTemplateOverrides.bodyText", "users.imageCompression", "assetMetadata.originalFilename", "publishedVersions.isSnapshot",
    "publishedVersions.visibilitySettings", "decisions.settings", "decisionRounds.result", "voterIdentities.metadata", "ballots.metadata",
  ]);
  it("covers every column that can hold a stored file or a snapshot of one", () => {
    const covered = new Set(sweep.REFERENCE_COLUMNS.map(([table, column]) => `${table}.${(column as { name: string }).name}`));
    const missing: string[] = [];
    for (const [tableName, table] of Object.entries(schema)) {
      if (!is(table, PgTable)) continue;
      for (const [propertyName, column] of Object.entries(getTableColumns(table))) {
        if (!/url|image|photo|logo|snapshot|payload|copy|media|file/i.test(column.name)) continue;
        if (covered.has(`${tableName}.${column.name}`) || NOT_STORED_FILES.has(`${tableName}.${propertyName}`)) continue;
        missing.push(`${tableName}.${propertyName}`);
      }
    }
    expect(missing, "Add these to REFERENCE_COLUMNS in server/services/asset-sweep.ts, or to NOT_STORED_FILES if they cannot hold a stored file").toEqual([]);
  });
});

describe("listing a local store", () => {
  it("pages through keys in order under a prefix", async () => {
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const root = await mkdtemp(path.join(tmpdir(), "list-"));
    try {
      const store = new local.LocalAssetStorage(root);
      for (const key of ["a/1.webp", "a/2.webp", "a/3.webp", "b/1.webp"]) await store.put({ key, body });
      const first = await store.list({ prefix: "a/", limit: 2 });
      expect(first.objects.map((o) => o.key)).toEqual(["a/1.webp", "a/2.webp"]);
      expect(first.cursor).toBeTruthy();
      const second = await store.list({ prefix: "a/", limit: 2, cursor: first.cursor });
      expect(second.objects.map((o) => o.key)).toEqual(["a/3.webp"]);
      expect(second.cursor).toBeUndefined();
      expect(second.objects[0].uploadedAt).toBeInstanceOf(Date);
      expect((await new local.LocalAssetStorage(path.join(root, "missing")).list()).objects).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
