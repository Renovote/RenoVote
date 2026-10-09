import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let assets: typeof import("../../server/services/assets");
let video: typeof import("../../server/services/showcase-video");
let storageIndex: typeof import("../../server/storage/index");
let schema: typeof import("../../server/database/schema");
let store: typeof import("../../server/decision-storage").decisionStorage;

beforeAll(async () => {
  h = await startServerHarness("asset-cleanup");
  assets = await import("../../server/services/assets");
  video = await import("../../server/services/showcase-video");
  storageIndex = await import("../../server/storage/index");
  schema = await import("../../server/database/schema");
  ({ decisionStorage: store } = await import("../../server/decision-storage"));
  await h.signInAsDemo();
});
afterAll(async () => {
  await h?.close();
});

const file = (name: string) => ({ buffer: Buffer.from(`bytes of ${name}`), originalname: name, mimetype: "image/webp", size: 20 });
const exists = (url: string) => storageIndex.assetStorage.exists(url.slice("/assets/".length));
const metadataRows = async (url: string) => h.db.select().from(schema.assetMetadata).where(eq(schema.assetMetadata.storageKey, url.slice("/assets/".length)));

async function newAddressWithProject() {
  const address = await h.storage.createAddress({ userId: h.ownerId, name: "Doomed", street: "1 St", city: "C", state: "S", zipCode: "0", country: "United States", isDefault: false, isPublic: false });
  const project = await h.storage.createProject({ addressId: address.id, name: "Doomed project", ownerId: h.ownerId });
  return { address, project };
}

describe("deleting an address or project", () => {
  it("removes every file uploaded for it, and only those", async () => {
    const { address, project } = await newAddressWithProject();
    const other = await newAddressWithProject();
    const own = await assets.storeUploadedAsset("ideas", file("a.webp"), { projectId: project.id, addressId: address.id, uploadedBy: h.ownerId });
    const floorplan = await assets.storeUploadedAsset("floorplans", file("plan.webp"), { addressId: address.id, uploadedBy: h.ownerId });
    const kept = await assets.storeUploadedAsset("ideas", file("b.webp"), { projectId: other.project.id, addressId: other.address.id, uploadedBy: h.ownerId });

    const response = await h.request("DELETE", `/api/addresses/${address.id}`);
    expect(response.response.status).toBe(200);

    expect(await exists(own.url)).toBe(false);
    expect(await exists(floorplan.url)).toBe(false);
    expect(await metadataRows(own.url)).toHaveLength(0);
    expect(await metadataRows(floorplan.url)).toHaveLength(0);
    expect(await exists(kept.url)).toBe(true);
    expect(await metadataRows(kept.url)).toHaveLength(1);
  });

  it("removes a deleted project's files but leaves the address's own", async () => {
    const { address, project } = await newAddressWithProject();
    const projectFile = await assets.storeUploadedAsset("project-media", file("hero.webp"), { projectId: project.id, addressId: address.id, uploadedBy: h.ownerId });
    const addressFile = await assets.storeUploadedAsset("floorplans", file("plan2.webp"), { addressId: address.id, uploadedBy: h.ownerId });

    expect((await h.request("DELETE", `/api/projects/${project.id}`)).response.status).toBe(200);
    expect(await exists(projectFile.url)).toBe(false);
    expect(await exists(addressFile.url)).toBe(true);
  });

  it("keeps the metadata row when an object cannot be deleted, so it still counts and can be retried", async () => {
    const { address, project } = await newAddressWithProject();
    const stored = await assets.storeUploadedAsset("ideas", file("stuck.webp"), { projectId: project.id, addressId: address.id });
    const key = stored.url.slice("/assets/".length);
    const original = storageIndex.assetStorage.delete.bind(storageIndex.assetStorage);
    storageIndex.assetStorage.delete = async () => { throw new Error("storage down"); };
    try {
      const result = await assets.purgeAssetKeys([key]);
      expect(result).toEqual({ deleted: 0, failed: 1 });
    } finally {
      storageIndex.assetStorage.delete = original;
    }
    expect(await metadataRows(stored.url)).toHaveLength(1);
    expect(await assets.purgeAssetKeys([key])).toEqual({ deleted: 1, failed: 0 });
    expect(await exists(stored.url)).toBe(false);
  });
});

describe("replacing or removing an image", () => {
  it("deletes an image nothing uses any more, and keeps one that is still in use", async () => {
    const { address, project } = await newAddressWithProject();
    const upload = (name: string) => assets.storeUploadedAsset("ideas", file(name), { projectId: project.id, addressId: address.id, uploadedBy: h.ownerId });
    const used = await upload("used.webp");
    const dropped = await upload("dropped.webp");
    const idea = await h.storage.createIdea({ projectId: project.id, title: "Has images", imageUrls: [used.url, dropped.url], createdById: h.ownerId });

    await h.storage.updateIdea(idea.id, { imageUrls: [used.url] });
    await video.cleanupUnusedMedia(project.id, [used.url, dropped.url]);
    expect(await exists(dropped.url)).toBe(false);
    expect(await metadataRows(dropped.url)).toHaveLength(0);
    expect(await exists(used.url)).toBe(true);
  });

  it("keeps an image a decision's saved snapshot still shows", async () => {
    const { address, project } = await newAddressWithProject();
    const photo = await assets.storeUploadedAsset("ideas", file("snap.webp"), { projectId: project.id, addressId: address.id, uploadedBy: h.ownerId });
    const idea = await h.storage.createIdea({ projectId: project.id, title: "Chosen", imageUrls: [photo.url], createdById: h.ownerId });
    const decision = await store.createDecidedDecision({ projectId: project.id, title: "Chosen", ideaId: idea.id, taskId: null, createdById: h.ownerId, snapshot: await store.buildIdeaSnapshot(idea.id, "Choice") });
    await store.addEvent(decision.id, "decided", h.ownerId, await store.buildIdeaSnapshot(idea.id, "Choice"));

    await h.storage.updateIdea(idea.id, { imageUrls: [] });
    await video.cleanupUnusedMedia(project.id, [photo.url]);
    expect(await exists(photo.url)).toBe(true);
  });

  it("never touches files that belong to another project or to nobody", async () => {
    const { address, project } = await newAddressWithProject();
    const other = await newAddressWithProject();
    const theirs = await assets.storeUploadedAsset("ideas", file("theirs.webp"), { projectId: other.project.id, addressId: other.address.id });
    const nobodys = await assets.storeUploadedAsset("misc", file("loose.webp"), {});
    await video.cleanupUnusedMedia(project.id, [theirs.url, nobodys.url, "/assets/images/shared-sample.webp", "https://example.com/x.png"]);
    expect(await exists(theirs.url)).toBe(true);
    expect(await exists(nobodys.url)).toBe(true);
    void address;
  });
});

describe("editing a project's cover images", () => {
  it("deletes the old cover once it is replaced", async () => {
    const owned = await newAddressWithProject();
    const upload = (name: string) => assets.storeUploadedAsset("project-media", file(name), { projectId: owned.project.id, addressId: owned.address.id, uploadedBy: h.ownerId });
    const first = await upload("cover-1.webp");
    const second = await upload("cover-2.webp");
    await h.storage.updateProject(owned.project.id, { featuredImageUrl: first.url });

    const response = await h.request("PATCH", `/api/projects/${owned.project.id}`, { featuredImageUrl: second.url });
    expect(response.response.status, JSON.stringify(response.json)).toBe(200);
    expect(await exists(first.url)).toBe(false);
    expect(await exists(second.url)).toBe(true);
  });
});
