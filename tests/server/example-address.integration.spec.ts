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
    expect(await h.storage.getPhasesByProjectId(projectId)).toHaveLength(3);
    expect((await h.storage.getTasksByProjectId(projectId)).length).toBeGreaterThanOrEqual(5);
    expect((await h.storage.getIdeasByProjectId(projectId)).length).toBeGreaterThanOrEqual(4);

    const decisions = await h.db.select().from(schema.decisions).where(eq(schema.decisions.projectId, projectId));
    const live = decisions.find((d) => d.title === "Which backsplash tile?")!;
    expect(live.status).toBe("voting");
    expect(decisions.find((d) => d.title === "Cabinet style")!.status).toBe("decided");
    // The live decision can be worked through by one person.
    const form = await rounds.getBallotForm(live.id, "newcomer");
    expect(form.canVote).toBe(true);
    expect(form.slots[0].candidates).toHaveLength(3);
    expect(await example.needsExampleAddress(h.db, "newcomer")).toBe(false);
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
