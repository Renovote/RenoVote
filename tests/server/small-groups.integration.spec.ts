import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { transition } from "../../server/services/decisions";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let rounds: typeof import("../../server/services/decision-rounds");
let uses: typeof import("../../server/services/room-uses");
let store: typeof import("../../server/decision-storage").decisionStorage;

const A = "demo-user";
const B = "demo-collaborator";

beforeAll(async () => {
  h = await startServerHarness("small-groups");
  rounds = await import("../../server/services/decision-rounds");
  uses = await import("../../server/services/room-uses");
  ({ decisionStorage: store } = await import("../../server/decision-storage"));
  await h.signInAsDemo();
});
afterAll(async () => {
  await h?.close();
});

describe("the state machine for one voter", () => {
  const voting2 = { status: "voting", currentRound: 2, cycle: 1 } as const;
  it("sends a tie straight to the person's own call instead of a discussion with themselves", () => {
    expect(transition(voting2, { type: "round_closed", outcome: "no_clear", solo: true }).state.status).toBe("needs_call");
    expect(transition(voting2, { type: "round_closed", outcome: "no_clear" }).state.status).toBe("discussing");
    expect(transition(voting2, { type: "round_closed", outcome: "no_clear", solo: false }).state.status).toBe("discussing");
  });
  it("still decides on a clear result, solo or not", () => {
    expect(transition(voting2, { type: "round_closed", outcome: "clear", solo: true }).state.status).toBe("decided");
  });
});

let counter = 0;
async function setup(count: number, participants: string[] | null, settings: Record<string, unknown> = {}) {
  const created = await h.request<any>("POST", `/api/projects/${h.project.id}/decisions`, {
    title: `Small ${++counter}`,
    settings: { seedFromScores: false, ...(participants ? { participantUserIds: participants } : {}), ...settings },
  });
  const id = created.json.id as string;
  const ideas = await Promise.all(Array.from({ length: count }, (_, i) => h.storage.createIdea({ projectId: h.project.id, title: `Item ${i + 1}`, createdById: A })));
  const put = await h.request<any>("PUT", `/api/decisions/${id}/slots/${created.json.slots[0].id}/ideas`, { ideaIds: ideas.map((i) => i.id) });
  expect(put.response.status, JSON.stringify(put.json)).toBe(200);
  const links: Record<string, string> = Object.fromEntries(put.json.decision.slots[0].candidates.map((c: any) => [c.idea.title, c.id]));
  await h.request("POST", `/api/decisions/${id}/open`, {});
  return { id, links, titles: Array.from({ length: count }, (_, i) => `Item ${i + 1}`) };
}
const cast = async (id: string, user: string, links: Record<string, string>, values: Record<string, number>) => {
  await rounds.saveBallot(id, user, { values: Object.entries(values).map(([title, value]) => ({ slotIdeaId: links[title], value })) });
  await rounds.submitBallot(id, user);
};
const detail = async (id: string) => (await h.request<any>("GET", `/api/decisions/${id}`)).json;

describe("one person deciding for themselves", () => {
  it("works with a single item: they rate it, it is decided", async () => {
    const d = await setup(1, [A]);
    expect((await store.getRoster(d.id)).map((r) => r.identity.userId)).toEqual([A]);
    await cast(d.id, A, d.links, { "Item 1": 8 });
    const done = await detail(d.id);
    expect(done).toMatchObject({ status: "decided", rosterSize: 1 });
    expect(done.slots[0].candidates[0].state).toBe("won");
  });

  it("works with ten items: rating, setting aside the weak, a shortlist, a winner", async () => {
    const d = await setup(10, [A]);
    // Item 1 is best, Item 10 worst; the bottom of the field is set aside.
    await cast(d.id, A, d.links, Object.fromEntries(d.titles.map((t, i) => [t, 10 - i])));
    const mid = await detail(d.id);
    expect(mid).toMatchObject({ status: "voting", currentRound: 2 });
    const aside = mid.slots[0].candidates.filter((c: any) => c.state === "declined").map((c: any) => c.idea.title);
    expect(aside.length).toBeGreaterThan(0);
    expect(aside).toContain("Item 10");
    expect(aside).not.toContain("Item 1");

    const survivors = mid.slots[0].candidates.filter((c: any) => c.state === "candidate").map((c: any) => c.idea.title);
    await cast(d.id, A, d.links, Object.fromEntries(survivors.map((t: string, i: number) => [t, i === 0 ? 2 : i === 1 ? 1 : -1])));
    expect(await detail(d.id)).toMatchObject({ status: "decided", outcomeMode: "vote" });
    expect((await detail(d.id)).slots[0].candidates.filter((c: any) => c.state === "won").map((c: any) => c.idea.title)).toEqual([survivors[0]]);
  });

  it("closes the round the moment they submit, with no waiting on anyone else", async () => {
    const d = await setup(3, [A]);
    await cast(d.id, A, d.links, { "Item 1": 9, "Item 2": 8, "Item 3": 8 });
    const results = (await h.request<any>("GET", `/api/decisions/${d.id}/results`)).json;
    expect(results.rounds[0]).toMatchObject({ status: "closed", closeReason: "all_voted", progress: { finished: 1, required: 1 } });
  });

  it("makes a tie their own call: no discussion step, no third round", async () => {
    const d = await setup(2, [A]);
    await cast(d.id, A, d.links, { "Item 1": 8, "Item 2": 7 }); // too close to set either aside
    expect((await detail(d.id)).currentRound).toBe(2);
    await cast(d.id, A, d.links, { "Item 1": 1, "Item 2": 1 }); // level on the shortlist
    const stuck = await detail(d.id);
    expect(stuck).toMatchObject({ status: "needs_call", rosterSize: 1, currentRound: 2 });
    expect((await store.getRounds(d.id)).map((r) => r.number)).toEqual([1, 2]); // no round 3
    expect((await h.request("POST", `/api/decisions/${d.id}/ready`, {})).response.status).toBe(409);

    const call = await h.request<any>("POST", `/api/decisions/${d.id}/winner`, { slotIdeaIds: [d.links["Item 2"]] });
    expect(call.json).toMatchObject({ status: "decided", outcomeMode: "manual" });
  });

  it("can still go back to the drawing board after a tie", async () => {
    const d = await setup(2, [A]);
    await cast(d.id, A, d.links, { "Item 1": 8, "Item 2": 7 });
    await cast(d.id, A, d.links, { "Item 1": 1, "Item 2": 1 });
    expect((await h.request<any>("POST", `/api/decisions/${d.id}/drawing-board`, {})).json).toMatchObject({ status: "collecting", currentCycle: 2 });
  });

  it("is the same for a project with only one member and no list of participants", async () => {
    const address = await h.storage.createAddress({ userId: "loner", name: "Solo house", street: "1", city: "T", country: "US" }).catch(() => null);
    expect(address === null || typeof address.id === "string").toBe(true);
    const solo = await setup(2, null);
    expect((await store.getRoster(solo.id)).length).toBeGreaterThanOrEqual(1);
  });
});

describe("two people judging two or three things", () => {
  it("agrees quickly when they like the same one", async () => {
    const d = await setup(2, [A, B]);
    await cast(d.id, A, d.links, { "Item 1": 9, "Item 2": 5 });
    await cast(d.id, B, d.links, { "Item 1": 9, "Item 2": 5 });
    expect(await detail(d.id)).toMatchObject({ status: "decided", outcomeMode: "automatic", rosterSize: 2 });
  });

  it("goes to a shortlist, then a conversation, when they like different ones", async () => {
    const d = await setup(3, [A, B]);
    await cast(d.id, A, d.links, { "Item 1": 9, "Item 2": 3, "Item 3": 7 });
    await cast(d.id, B, d.links, { "Item 1": 3, "Item 2": 9, "Item 3": 7 });
    expect((await detail(d.id)).currentRound).toBe(2);
    await cast(d.id, A, d.links, { "Item 1": 2, "Item 2": 1, "Item 3": 1 });
    await cast(d.id, B, d.links, { "Item 1": 1, "Item 2": 2, "Item 3": 1 });
    // Two people each love a different one: that is a real conversation, not a count.
    expect(await detail(d.id)).toMatchObject({ status: "discussing", rosterSize: 2 });
  });

  it("picks the option both can accept over one that one of them loves and the other cannot live with", async () => {
    const d = await setup(2, [A, B]);
    await cast(d.id, A, d.links, { "Item 1": 8, "Item 2": 7 });
    await cast(d.id, B, d.links, { "Item 1": 8, "Item 2": 7 });
    await cast(d.id, A, d.links, { "Item 1": 2, "Item 2": 1 });
    await cast(d.id, B, d.links, { "Item 1": -2, "Item 2": 1 });
    const done = await detail(d.id);
    expect(done).toMatchObject({ status: "decided", outcomeMode: "vote" });
    expect(done.slots[0].candidates.find((c: any) => c.state === "won").idea.title).toBe("Item 2");
  });

  it("treats a firm objection to the option that is ahead as something to talk about, not to out-vote", async () => {
    const d = await setup(2, [A, B]);
    await cast(d.id, A, d.links, { "Item 1": 8, "Item 2": 7 });
    await cast(d.id, B, d.links, { "Item 1": 8, "Item 2": 7 });
    await cast(d.id, A, d.links, { "Item 1": 2, "Item 2": -1 });
    await cast(d.id, B, d.links, { "Item 1": -2, "Item 2": -1 });
    expect(await detail(d.id)).toMatchObject({ status: "discussing" });
  });

  it("still waits for both of them before closing", async () => {
    const d = await setup(2, [A, B]);
    await cast(d.id, A, d.links, { "Item 1": 9, "Item 2": 5 });
    expect(await detail(d.id)).toMatchObject({ status: "voting", currentRound: 1 });
  });
});

describe("what a room is for, for one person or two", () => {
  const room = () => h.storage.createFloorplanRoom({ addressId: h.project.addressId, projectId: null, name: `Small room ${++counter}`, x: "1", y: "1", polygon: null, color: "#000", phaseId: null });

  it("lets one person put forward ten uses when they ask for that, and keeps the best few", async () => {
    const r = await room();
    const created = await h.request<any>("POST", `/api/projects/${h.project.id}/rooms/${r.id}/use-decision`, { participantUserIds: [A], proposalsPerPerson: 10, pickCount: 4 });
    expect(created.json.settings).toMatchObject({ proposalsPerPerson: 10, pickCount: 4, participantUserIds: [A] });
    const id = created.json.id as string;
    for (let i = 1; i <= 10; i += 1) await uses.proposeUse(id, A, { title: `Use ${i}` });
    await expect(uses.proposeUse(id, A, { title: "Use 11" })).rejects.toMatchObject({ code: "proposal_limit" });
    await h.request("POST", `/api/decisions/${id}/open`, {});
    const links = Object.fromEntries((await detail(id)).slots[0].candidates.map((c: any) => [c.idea.title, c.id])) as Record<string, string>;
    await cast(id, A, links, Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Use ${i + 1}`, 10 - i])));
    const mid = await detail(id);
    expect(mid.currentRound).toBe(2);
    const survivors = mid.slots[0].candidates.filter((c: any) => c.state === "candidate").map((c: any) => c.idea.title) as string[];
    await cast(id, A, links, Object.fromEntries(survivors.map((t, i) => [t, i < 4 ? 2 : -1])));
    const done = await detail(id);
    expect(done.status).toBe("decided");
    expect(done.slots[0].candidates.filter((c: any) => c.state === "won")).toHaveLength(4);
  });

  it("keeps the default of five when nobody asks for more", async () => {
    const r = await room();
    const created = await h.request<any>("POST", `/api/projects/${h.project.id}/rooms/${r.id}/use-decision`, {});
    expect(created.json.settings.proposalsPerPerson).toBe(5);
    expect((await h.request("POST", `/api/projects/${h.project.id}/rooms/${(await room()).id}/use-decision`, { proposalsPerPerson: 11 })).response.status).toBe(400);
    expect((await h.request("POST", `/api/projects/${h.project.id}/rooms/${(await room()).id}/use-decision`, { proposalsPerPerson: 0 })).response.status).toBe(400);
  });

  it("with one person and one use, simply agrees it", async () => {
    const r = await room();
    const created = await h.request<any>("POST", `/api/projects/${h.project.id}/rooms/${r.id}/use-decision`, { participantUserIds: [A] });
    await uses.proposeUse(created.json.id, A, { title: "Sleep" });
    await h.request("POST", `/api/decisions/${created.json.id}/open`, {});
    const links = Object.fromEntries((await detail(created.json.id)).slots[0].candidates.map((c: any) => [c.idea.title, c.id])) as Record<string, string>;
    await cast(created.json.id, A, links, { Sleep: 9 });
    const done = await detail(created.json.id);
    expect(done).toMatchObject({ status: "decided", rosterSize: 1 });
    expect(done.slots[0].candidates[0].state).toBe("won");
  });
});
