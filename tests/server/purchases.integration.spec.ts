import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { orderByInfo, purchaseTimestamps } from "../../server/services/purchases";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;

beforeAll(async () => {
  h = await startServerHarness("purchases");
  await h.signInAsDemo();
});
afterAll(async () => {
  await h?.close();
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2030-06-01T12:00:00.000Z");

describe("purchase timestamps", () => {
  const base = { purchaseStatus: "considering", orderedAt: null, deliveredAt: null, installedAt: null };

  it("stamps the stage it moves to, and nothing before it", () => {
    expect(purchaseTimestamps(base, { purchaseStatus: "ordered" }, NOW)).toEqual({ orderedAt: NOW, deliveredAt: null, installedAt: null });
    expect(purchaseTimestamps({ ...base, purchaseStatus: "ordered", orderedAt: NOW }, { purchaseStatus: "delivered" }, new Date(NOW.getTime() + DAY))).toEqual({
      deliveredAt: new Date(NOW.getTime() + DAY),
      installedAt: null,
    });
  });

  it("does not restamp a stage that already has a date", () => {
    const earlier = new Date("2030-05-01T00:00:00.000Z");
    expect(purchaseTimestamps({ ...base, purchaseStatus: "ordered", orderedAt: earlier }, { purchaseStatus: "ordered" }, NOW)).toEqual({ deliveredAt: null, installedAt: null });
  });

  it("clears later stages when a product is moved back", () => {
    const stamped = { purchaseStatus: "installed", orderedAt: NOW, deliveredAt: NOW, installedAt: NOW };
    expect(purchaseTimestamps(stamped, { purchaseStatus: "ordered" }, NOW)).toEqual({ deliveredAt: null, installedAt: null });
    expect(purchaseTimestamps(stamped, { purchaseStatus: "chosen" }, NOW)).toEqual({ orderedAt: null, deliveredAt: null, installedAt: null });
  });

  it("lets an explicit date win over the automatic one, including a date in the past", () => {
    const past = new Date("2030-01-01T00:00:00.000Z");
    expect(purchaseTimestamps(base, { purchaseStatus: "ordered", orderedAt: past }, NOW).orderedAt).toBe(past);
    expect(purchaseTimestamps(base, { orderedAt: past }, NOW)).toEqual({ orderedAt: past });
  });
});

describe("order-by dates", () => {
  const start = new Date(NOW.getTime() + 60 * DAY);
  const info = (over: Partial<Parameters<typeof orderByInfo>[0]> = {}) =>
    orderByInfo({ status: "chosen", leadTimeDays: 30, taskStart: start, now: NOW, ...over });

  it("is the task start minus the lead time", () => {
    expect(info().orderBy?.toISOString()).toBe(new Date(start.getTime() - 30 * DAY).toISOString());
  });

  it("flags how urgent it is", () => {
    expect(info().urgency).toBe("ok");
    expect(info({ leadTimeDays: 50 }).urgency).toBe("soon");
    expect(info({ leadTimeDays: 14 + 46 }).urgency).toBe("soon");
    expect(info({ leadTimeDays: 70 }).urgency).toBe("overdue");
  });

  it("says nothing without a lead time or a task start, or once ordered", () => {
    expect(info({ leadTimeDays: null })).toEqual({ orderBy: null, urgency: null });
    expect(info({ taskStart: null })).toEqual({ orderBy: null, urgency: null });
    expect(info({ status: "ordered" })).toEqual({ orderBy: null, urgency: null });
    expect(info({ status: "installed", leadTimeDays: 999 }).urgency).toBeNull();
  });

  it("accepts a zero lead time", () => {
    expect(info({ leadTimeDays: 0 }).orderBy?.toISOString()).toBe(start.toISOString());
  });
});

describe("products and purchases over the API", () => {
  const newIdea = (title: string) => h.storage.createIdea({ projectId: h.project.id, title, createdById: h.ownerId });
  const addItem = async (ideaId: string, body: Record<string, unknown> = {}) => {
    const res = await h.request<any>("POST", `/api/ideas/${ideaId}/featured-items`, { name: "Faucet", ...body });
    expect(res.response.status, JSON.stringify(res.json)).toBe(201);
    return res.json;
  };
  const patch = (id: string, body: Record<string, unknown>) => h.request<any>("PATCH", `/api/featured-items/${id}`, body);

  it("starts a new product as considering, with its specs saved", async () => {
    const idea = await newIdea("Bridge faucet");
    const item = await addItem(idea.id, { dimensions: "8 x 12 in", finish: "Brushed brass", material: "Solid brass", leadTimeDays: 21, warrantyNote: "5 years", returnPolicy: "No returns on special orders", batchNote: "Lot 44", spareQuantity: 1 });
    expect(item).toMatchObject({ purchaseStatus: "considering", dimensions: "8 x 12 in", finish: "Brushed brass", material: "Solid brass", leadTimeDays: 21, spareQuantity: 1 });
  });

  it("moves a product through ordered, delivered and installed with dates, and back", async () => {
    const idea = await newIdea("Tile");
    const item = await addItem(idea.id);
    const ordered = (await patch(item.id, { purchaseStatus: "ordered" })).json;
    expect(ordered.purchaseStatus).toBe("ordered");
    expect(ordered.orderedAt).toBeTruthy();
    expect(ordered.deliveredAt).toBeNull();

    const delivered = (await patch(item.id, { purchaseStatus: "delivered" })).json;
    expect(delivered.deliveredAt).toBeTruthy();
    expect(delivered.orderedAt).toBe(ordered.orderedAt);

    const back = (await patch(item.id, { purchaseStatus: "chosen" })).json;
    expect(back).toMatchObject({ purchaseStatus: "chosen", orderedAt: null, deliveredAt: null });
  });

  it("rejects an unknown status, a negative or fractional lead time, and absurd values", async () => {
    const idea = await newIdea("Validated product");
    const item = await addItem(idea.id);
    for (const body of [{ purchaseStatus: "lost" }, { leadTimeDays: -1 }, { leadTimeDays: 1.5 }, { leadTimeDays: 5000 }, { spareQuantity: -2 }]) {
      expect((await patch(item.id, body)).response.status, JSON.stringify(body)).toBe(400);
    }
    expect((await patch(item.id, { leadTimeDays: null })).response.status).toBe(200);
  });

  it("makes a winner's products chosen, and un-chooses them if the winner changes, but never undoes an order", async () => {
    const decisionService = await import("../../server/services/decision-rounds");
    const a = await newIdea("Option A");
    const b = await newIdea("Option B");
    const productA = await addItem(a.id, { name: "A product" });
    const productB = await addItem(b.id, { name: "B product" });
    const created = await h.request<any>("POST", `/api/projects/${h.project.id}/decisions`, { title: "Pick", settings: { seedFromScores: false } });
    const slotId = created.json.slots[0].id;
    const put = await h.request<any>("PUT", `/api/decisions/${created.json.id}/slots/${slotId}/ideas`, { ideaIds: [a.id, b.id] });
    const linkOf = (ideaId: string) => put.json.decision.slots[0].candidates.find((c: any) => c.ideaId === ideaId).id;

    await decisionService.setWinner(created.json.id, h.ownerId, { slotIdeaIds: [linkOf(a.id)] });
    const statusOf = async (id: string) => (await h.storage.getFeaturedItem(id))!.purchaseStatus;
    expect(await statusOf(productA.id)).toBe("chosen");
    expect(await statusOf(productB.id)).toBe("considering");

    await decisionService.setWinner(created.json.id, h.ownerId, { slotIdeaIds: [linkOf(b.id)] });
    expect(await statusOf(productA.id)).toBe("considering");
    expect(await statusOf(productB.id)).toBe("chosen");

    // A product that has been ordered stays ordered even if the decision changes.
    await patch(productB.id, { purchaseStatus: "ordered" });
    await decisionService.setWinner(created.json.id, h.ownerId, { slotIdeaIds: [linkOf(a.id)] });
    expect(await statusOf(productB.id)).toBe("ordered");
    expect(await statusOf(productA.id)).toBe("chosen");
  });

  it("lists purchases with order-by dates from the task the idea was promoted to", async () => {
    const idea = await newIdea("Slab countertop");
    const item = await addItem(idea.id, { name: "Quartz slab", leadTimeDays: 45, purchaseStatus: "chosen" });
    const phase = await h.storage.createPhase({ projectId: h.project.id, name: "Purchases phase" });
    const start = new Date(Date.now() + 30 * DAY);
    const task = await h.storage.createTask({ projectId: h.project.id, phaseId: phase.id, name: "Install counters", startDate: start });
    const { decisionStorage } = await import("../../server/decision-storage");
    await decisionStorage.createDecidedDecision({ projectId: h.project.id, title: "Counters", ideaId: idea.id, taskId: task.id, createdById: h.ownerId, snapshot: {} });

    const list = (await h.request<any[]>("GET", `/api/projects/${h.project.id}/purchases`)).json!;
    const row = list.find((entry) => entry.id === item.id)!;
    expect(row).toMatchObject({ ideaTitle: "Slab countertop", purchaseStatus: "chosen", leadTimeDays: 45, taskId: task.id, taskName: "Install counters", urgency: "overdue" });
    expect(new Date(row.orderBy).getTime()).toBeCloseTo(start.getTime() - 45 * DAY, -3);

    await patch(item.id, { purchaseStatus: "ordered" });
    const after = ((await h.request<any[]>("GET", `/api/projects/${h.project.id}/purchases`)).json!).find((entry) => entry.id === item.id)!;
    expect(after).toMatchObject({ purchaseStatus: "ordered", orderBy: null, urgency: null });
  });

  it("keeps purchase details private: the public showcase never carries them", async () => {
    const idea = await newIdea("Private details");
    await addItem(idea.id, { name: "Secret item", warrantyNote: "internal note", receiptUrl: "https://example.com/receipt", returnPolicy: "private policy", batchNote: "lot 9", isPublic: true });
    const { publishedVersions } = await import("../../server/database/schema");
    const rows = await h.db.select().from(publishedVersions);
    expect(JSON.stringify(rows)).not.toContain("internal note");
    // The public endpoint builds items from an explicit allowlist of fields.
    const publicItems = await h.request<any[]>("GET", `/api/showcase/${h.project.id}/featured-items`);
    expect(JSON.stringify(publicItems.json ?? [])).not.toMatch(/internal note|receipt|private policy|lot 9|purchaseStatus/);
  });

  it("denies purchases and product changes to people outside the project", async () => {
    const address = await h.storage.createAddress({ userId: "demo-collaborator", name: "Other", street: "9", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Other", isPublic: false });
    const idea = await h.storage.createIdea({ projectId: project.id, title: "Theirs", createdById: "demo-collaborator" });
    const item = await h.storage.createFeaturedItem({ ideaId: idea.id, name: "Theirs" } as never);
    expect((await h.request("GET", `/api/projects/${project.id}/purchases`)).response.status).toBe(403);
    expect((await patch(item.id, { purchaseStatus: "ordered" })).response.status).toBe(403);
    expect((await h.storage.getFeaturedItem(item.id))!.purchaseStatus).toBe("considering");
  });
});

describe("existing purchases", () => {
  it("treats a product with a price already paid as ordered when upgrading", async () => {
    const { dataMigrations } = await import("../../server/database/schema");
    const { eq } = await import("drizzle-orm");
    const idea = await h.storage.createIdea({ projectId: h.project.id, title: "Paid", createdById: h.ownerId });
    const paid = await h.storage.createFeaturedItem({ ideaId: idea.id, name: "Paid item", purchasedPrice: "12.50" } as never);
    const unpaid = await h.storage.createFeaturedItem({ ideaId: idea.id, name: "Unpaid item" } as never);
    await h.db.delete(dataMigrations).where(eq(dataMigrations.id, "purchase_status_from_paid_price"));
    await h.bootstrap.backfillPurchaseStatus();
    expect((await h.storage.getFeaturedItem(paid.id))!.purchaseStatus).toBe("ordered");
    expect((await h.storage.getFeaturedItem(unpaid.id))!.purchaseStatus).toBe("considering");

    // It runs once: a later change is not overwritten on the next start.
    await h.storage.updateFeaturedItem(paid.id, { purchaseStatus: "chosen" });
    await h.bootstrap.backfillPurchaseStatus();
    expect((await h.storage.getFeaturedItem(paid.id))!.purchaseStatus).toBe("chosen");
  });
});
