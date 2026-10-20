import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let example: typeof import("../../server/exampleProject");
let schema: typeof import("../../server/database/schema");
let rounds: typeof import("../../server/services/decision-rounds");

beforeAll(async () => {
  h = await startServerHarness("example-address");
  example = await import("../../server/exampleProject");
  schema = await import("../../server/database/schema");
  rounds = await import("../../server/services/decision-rounds");
});
afterAll(async () => {
  // Opening a vote sends its notice in the background; let it finish before the database closes.
  await new Promise((resolve) => setTimeout(resolve, 100));
  await h?.close();
});

async function freshUser(id: string) {
  return h.storage.upsertUser({ id, email: `${id}@example.com`, name: id, firstName: id, emailVerified: true });
}

describe("the example address", () => {
  it("gives a new account a practice project that teaches the process", async () => {
    await freshUser("newcomer");
    expect(await example.needsExampleAddress(h.db, "newcomer")).toBe(true);
    const { addressId, projectId } = await example.seedExampleAddress({ db: h.db, userId: "newcomer" });

    const [address] = await h.db.select().from(schema.addresses).where(eq(schema.addresses.id, addressId));
    expect(address.name).toBe("Example Address");
    expect(await h.storage.getPhasesByProjectId(projectId)).toHaveLength(4);
    expect((await h.storage.getTasksByProjectId(projectId)).length).toBeGreaterThanOrEqual(5);
    expect((await h.storage.getIdeasByProjectId(projectId)).length).toBeGreaterThanOrEqual(5);

    const decisions = await h.db.select().from(schema.decisions).where(eq(schema.decisions.projectId, projectId));
    const live = decisions.find((d) => d.title === "Which backsplash tile?")!;
    expect(live.status).toBe("voting");
    expect(decisions.find((d) => d.title === "Cabinet style")!.status).toBe("decided");
    // Deciding it worked like the real thing: the winning cabinets are chosen and attached to their task, the other idea is not.
    const items = await h.storage.getFeaturedItemsByProjectId(projectId);
    expect(items.find((item) => item.name === "White shaker cabinet set")!.purchaseStatus).toBe("chosen");
    expect(items.find((item) => item.name === "Flat-panel oak cabinet set")!.purchaseStatus).toBe("considering");
    const ideaRows = await h.storage.getIdeasByProjectId(projectId);
    expect(ideaRows.find((idea) => idea.title === "Shaker cabinets")).toMatchObject({ status: "approved" });
    // The live decision can be worked through by one person.
    const form = await rounds.getBallotForm(live.id, "newcomer");
    expect(form.canVote).toBe(true);
    expect(form.slots[0].candidates).toHaveLength(3);
    expect(await example.needsExampleAddress(h.db, "newcomer")).toBe(false);
  });

  it("is public from the start, published, and leaves purchase details and contingency out", async () => {
    await freshUser("sharer");
    const { addressId, projectId } = await example.seedExampleAddress({ db: h.db, userId: "sharer" });
    const [address] = await h.db.select().from(schema.addresses).where(eq(schema.addresses.id, addressId));
    const [project] = await h.db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
    expect(Boolean(address.isPublic)).toBe(true);
    expect([Boolean(project.isPublic), Boolean(project.isExample)]).toEqual([true, true]);
    expect(Boolean((await h.storage.getLatestPublishedVersion(projectId))?.isLatestPublished)).toBe(true);

    h.signOut();
    const listed = await h.request<any[]>("GET", "/api/public-projects");
    const entry = listed.json!.find((candidate) => candidate.id === projectId);
    expect(entry, "the example appears in the public list").toBeTruthy();
    const items = await h.request<any[]>("GET", `/api/showcase/${projectId}/featured-items`);
    expect(items.response.status).toBe(200);
    const text = JSON.stringify([entry, items.json]);
    for (const hidden of ["contingency", "purchaseStatus", "leadTimeDays", "receiptUrl"]) expect(text).not.toContain(hidden);
    await h.signInAsDemo();
  });

  it("does not use up a plan's project or showcase allowance", async () => {
    const entitlements = await import("../../server/entitlements");
    await freshUser("counter");
    const before = { active: await entitlements.countActiveProjects(), shown: await entitlements.countPublicShowcases() };
    await example.seedExampleAddress({ db: h.db, userId: "counter" });
    expect(await entitlements.countActiveProjects()).toBe(before.active);
    expect(await entitlements.countPublicShowcases()).toBe(before.shown);
  });

  it("is removed completely by deleting the address, and never comes back", async () => {
    await freshUser("leaver");
    const { addressId, projectId } = await example.seedExampleAddress({ db: h.db, userId: "leaver" });
    await h.storage.deleteAddress(addressId);

    const count = async (table: any, column: any) => (await h.db.select().from(table).where(eq(column, projectId))).length;
    expect(await count(schema.projects, schema.projects.id)).toBe(0);
    expect(await count(schema.phases, schema.phases.projectId)).toBe(0);
    expect(await count(schema.tasks, schema.tasks.projectId)).toBe(0);
    expect(await count(schema.ideas, schema.ideas.projectId)).toBe(0);
    expect(await count(schema.decisions, schema.decisions.projectId)).toBe(0);
    expect(await count(schema.categories, schema.categories.projectId)).toBe(0);
    expect((await h.db.select().from(schema.floorplanRooms).where(eq(schema.floorplanRooms.addressId, addressId))).length).toBe(0);
    expect(await example.needsExampleAddress(h.db, "leaver")).toBe(false);
  });

  it("does not touch the demo account's own sample renovation", async () => {
    const projects = await h.storage.getProjectsByOwnerId(h.ownerId);
    expect(projects.some((p) => p.name === "Example: Kitchen Refresh")).toBe(false);
  });
});

describe("the example's budget", () => {
  it("counts each amount once: a phase's estimate is its cost items', not that plus a copy", async () => {
    await freshUser("budget-reader");
    const { projectId } = await example.seedExampleAddress({ db: h.db, userId: "budget-reader" });
    const { buildBudgetSummary } = await import("../../server/services/budget-summary");
    const summary = await buildBudgetSummary(projectId);
    const build = summary.phases.find((phase) => phase.name === "Build")!;
    expect(build.totals.phaseEstimate).toBe(0);
    expect(build.totals.estimated).toBe(9000);
    expect(summary.phases.reduce((sum, phase) => sum + phase.totals.estimated, 0)).toBe(11300);
    // Nothing is over budget in the example.
    expect(summary.phases.every((phase) => phase.totals.variance <= 0)).toBe(true);
  });
});

describe("the example's pictures", () => {
  it("only point at images that exist, and tell the story the photos show", async () => {
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    await freshUser("pictures");
    const { projectId, addressId } = await example.seedExampleAddress({ db: h.db, userId: "pictures" });
    const project = (await h.storage.getProject(projectId))!;
    const address = (await h.storage.getAddress(addressId))!;
    const tasks = await h.storage.getTasksByProjectId(projectId);
    const ideas = await h.storage.getIdeasByProjectId(projectId);
    const products = await h.storage.getFeaturedItemsByProjectId(projectId);
    const vendors = await h.storage.getVendorsByProjectId(projectId);
    const photos = (await Promise.all(tasks.map((task) => h.storage.getTaskPhotos(task.id)))).flat();

    const urls = [project.featuredImageUrl, project.startingImageUrl, address.floorplanUrl, ...tasks.map((task) => task.featuredPhotoUrl), ...ideas.flatMap((idea) => idea.imageUrls ?? []), ...products.map((item) => item.imageUrl), ...vendors.map((vendor) => vendor.logoUrl), ...photos.map((photo) => photo.photoUrl)];
    const used = [...new Set(urls.filter((url): url is string => !!url))];
    expect(used.length).toBeGreaterThanOrEqual(17);
    for (const url of used) {
      expect(url).toMatch(/^\/assets\/images\/.+\.webp$/);
      await expect(readFile(path.join(process.cwd(), "data", url.replace("/assets/", ""))), url).resolves.toBeTruthy();
    }

    // Everything that can show a picture does; the only blanks are things with nothing to show.
    expect(ideas.every((idea) => (idea.imageUrls ?? []).length > 0)).toBe(true);
    expect(products.every((item) => !!item.imageUrl)).toBe(true);
    // The gallery follows the work: finished tasks have a before and an after, started ones have
    // progress photos, and nothing that has not happened yet shows work.
    const photosOf = (name: string) => photos.filter((photo) => photo.taskId === tasks.find((task) => task.name === name)!.id).sort((x, y) => x.order - y.order);
    for (const name of ["Remove old cabinets", "Patch and prime walls"]) {
      expect(tasks.find((task) => task.name === name)!.status).toBe("completed");
      const types = photosOf(name).map((photo) => photo.photoType);
      expect(types[0], `${name} starts with its before`).toBe("before");
      expect(types[types.length - 1], `${name} ends with its after`).toBe("after");
    }
    expect(photosOf("Remove old cabinets")).toHaveLength(4);
    expect(photosOf("Measure and mark layout").length).toBeGreaterThanOrEqual(2);
    expect(tasks.find((task) => task.name === "Measure and mark layout")!.status).toBe("in_progress");
    expect(photosOf("Install cabinets")).toHaveLength(0);
    expect(photos.every((photo) => !!photo.caption)).toBe(true);
  });
});

describe("the example's dates", () => {
  const DAY = 24 * 60 * 60 * 1000;
  it("are counted from the day the account is created, so the current phase is under way", async () => {
    await freshUser("on-schedule");
    const before = Date.now();
    const { projectId } = await example.seedExampleAddress({ db: h.db, userId: "on-schedule" });
    const phases = (await h.storage.getPhasesByProjectId(projectId)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const tasks = await h.storage.getTasksByProjectId(projectId);
    const at = (value: unknown) => new Date(value as string | Date).getTime();

    // Every date is real, and the phases run one after another.
    for (const phase of phases) expect(Number.isFinite(at(phase.startDate)) && Number.isFinite(at(phase.endDate))).toBe(true);
    for (let index = 1; index < phases.length; index++) expect(at(phases[index].startDate)).toBeGreaterThan(at(phases[index - 1].endDate));

    // Today falls inside exactly one phase, and that is the one in progress. Earlier ones are done, later ones not started.
    const current = phases.filter((phase) => at(phase.startDate) <= before && at(phase.endDate) >= before);
    expect(current).toHaveLength(1);
    expect(current[0].status).toBe("in_progress");
    for (const phase of phases) {
      if (at(phase.endDate) < before) expect(phase.status).toBe("completed");
      if (at(phase.startDate) > before) expect(phase.status).toBe("pending");
    }

    // Nothing is more than a couple of months from today, and each task sits inside its own phase.
    for (const task of tasks) {
      expect(Math.abs(at(task.startDate) - before)).toBeLessThan(70 * DAY);
      const phase = phases.find((candidate) => candidate.id === task.phaseId)!;
      expect(at(task.startDate)).toBeGreaterThanOrEqual(at(phase.startDate) - DAY);
      expect(at(task.endDate)).toBeLessThanOrEqual(at(phase.endDate) + DAY);
    }
  });
});
