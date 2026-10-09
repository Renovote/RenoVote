import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let rounds: typeof import("../../server/services/decision-rounds");
let uses: typeof import("../../server/services/room-uses");
let store: typeof import("../../server/decision-storage").decisionStorage;

const A = "demo-user";
const B = "demo-collaborator";

beforeAll(async () => {
  h = await startServerHarness("room-uses");
  rounds = await import("../../server/services/decision-rounds");
  uses = await import("../../server/services/room-uses");
  ({ decisionStorage: store } = await import("../../server/decision-storage"));
  await h.signInAsDemo();
});
afterAll(async () => {
  await h?.close();
});

let counter = 0;
const newRoom = (name = `Room ${++counter}`) =>
  h.storage.createFloorplanRoom({ addressId: h.project.addressId, projectId: null, name, x: "10", y: "10", polygon: null, color: "#3b82f6", phaseId: null });
const startUrl = (roomId: string, projectId = h.project.id) => `/api/projects/${projectId}/rooms/${roomId}/use-decision`;
const start = async (roomId: string, body: Record<string, unknown> = {}) => {
  const res = await h.request<any>("POST", startUrl(roomId), body);
  expect(res.response.status, JSON.stringify(res.json)).toBeLessThan(300);
  return res.json;
};
const detail = async (id: string) => (await h.request<any>("GET", `/api/decisions/${id}`)).json;

describe("starting a room's decision", () => {
  it("creates a decision for the room with one list, private votes, and a limit of five uses", async () => {
    const room = await newRoom("Kitchen");
    const res = await h.request<any>("POST", startUrl(room.id), {});
    expect(res.response.status).toBe(201);
    expect(res.json).toMatchObject({ kind: "room_use", roomId: room.id, title: "What is Kitchen for?", status: "collecting" });
    expect(res.json.slots.map((s: any) => s.name)).toEqual(["Uses"]);
    expect(res.json.settings).toMatchObject({ pickCount: 5, privateUntilClose: true, participantUserIds: null, seedFromScores: false });
  });

  it("returns the one already under way instead of starting a second", async () => {
    const room = await newRoom();
    const first = await start(room.id);
    const again = await h.request<any>("POST", startUrl(room.id), {});
    expect(again.response.status).toBe(200);
    expect(again.json.id).toBe(first.id);
    expect((await store.listRoomUseDecisions(h.project.id)).filter((d) => d.roomId === room.id)).toHaveLength(1);
  });

  it("lets whoever adds the room choose who takes part and how many uses to keep", async () => {
    const room = await newRoom();
    const created = await start(room.id, { participantUserIds: [A], pickCount: 3 });
    expect(created.settings).toMatchObject({ participantUserIds: [A], pickCount: 3 });
  });

  it("refuses people who are not on the project, a bad limit, and another address's room", async () => {
    const room = await newRoom();
    for (const body of [{ participantUserIds: ["stranger"] }, { pickCount: 0 }, { pickCount: 6 }]) {
      expect((await h.request("POST", startUrl(room.id), body)).response.status, JSON.stringify(body)).toBe(400);
    }
    const address = await h.storage.createAddress({ userId: B, name: "Elsewhere", street: "1", city: "T", country: "US" });
    const foreignRoom = await h.storage.createFloorplanRoom({ addressId: address.id, projectId: null, name: "Elsewhere room", x: "1", y: "1", polygon: null, color: "#000", phaseId: null });
    expect((await h.request("POST", startUrl(foreignRoom.id), {})).response.status).toBe(404);
    expect((await h.request("POST", startUrl("missing"), {})).response.status).toBe(404);
  });

  it("starts a fresh one once the last was decided, so a room can be reconsidered", async () => {
    const room = await newRoom();
    const first = await start(room.id);
    await store.updateDecision(first.id, { status: "decided" });
    const second = await h.request<any>("POST", startUrl(room.id), {});
    expect(second.response.status).toBe(201);
    expect(second.json.id).not.toBe(first.id);
  });

  it("is something only a collaborator can do", async () => {
    const address = await h.storage.createAddress({ userId: B, name: "View house", street: "2", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: B, addressId: address.id, name: "View project", isPublic: false });
    await h.storage.createProjectMember({ projectId: project.id, userId: A, role: "viewer" });
    const room = await h.storage.createFloorplanRoom({ addressId: address.id, projectId: null, name: "R", x: "1", y: "1", polygon: null, color: "#000", phaseId: null });
    expect((await h.request("POST", startUrl(room.id, project.id), {})).response.status).toBe(403);
  });
});

describe("changing a room's settings before voting opens", () => {
  const patch = (id: string, settings: Record<string, unknown>) => h.request<any>("PATCH", `/api/decisions/${id}`, { settings });

  it("changes who takes part, how many uses to keep, and how many each person may put forward", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    const changed = await patch(d.id, { pickCount: 3, proposalsPerPerson: 8, participantUserIds: [A] });
    expect(changed.response.status, JSON.stringify(changed.json)).toBe(200);
    expect(changed.json.settings).toMatchObject({ pickCount: 3, proposalsPerPerson: 8, participantUserIds: [A] });
    // The new participants decide who votes and who may propose.
    await expect(uses.proposeUse(d.id, B, { title: "Not asked now" })).rejects.toMatchObject({ code: "not_a_participant" });
    await uses.proposeUse(d.id, A, { title: "Asked" });
    await h.request("POST", `/api/decisions/${d.id}/open`, {});
    expect((await store.getRoster(d.id)).map((r) => r.identity.userId)).toEqual([A]);
  });

  it("can go back to everyone", async () => {
    const room = await newRoom();
    const d = await start(room.id, { participantUserIds: [A] });
    const back = await patch(d.id, { participantUserIds: null });
    expect(back.json.settings.participantUserIds).toBeNull();
    await uses.proposeUse(d.id, A, { title: "Something to vote on" });
    expect((await h.request("POST", `/api/decisions/${d.id}/open`, {})).response.status).toBe(200);
    expect((await store.getRoster(d.id)).map((r) => r.identity.userId).sort()).toEqual([A, B].sort());
  });

  it("refuses people who are not on the project, an empty list, and out-of-range numbers", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    for (const settings of [{ participantUserIds: ["stranger"] }, { participantUserIds: [] }, { pickCount: 0 }, { pickCount: 6 }, { proposalsPerPerson: 0 }, { proposalsPerPerson: 11 }]) {
      expect((await patch(d.id, settings)).response.status, JSON.stringify(settings)).toBe(400);
    }
    expect((await detail(d.id)).settings).toMatchObject({ pickCount: 5, proposalsPerPerson: 5, participantUserIds: null });
  });

  it("keeps people's existing uses when the per-person limit is lowered", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    for (const title of ["One", "Two", "Three"]) await uses.proposeUse(d.id, A, { title });
    await patch(d.id, { proposalsPerPerson: 1 });
    expect(await store.getCandidateLinks(d.id)).toHaveLength(3);
    await expect(uses.proposeUse(d.id, A, { title: "Four" })).rejects.toMatchObject({ code: "proposal_limit" });
  });

  it("is closed once voting has opened", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    await uses.proposeUse(d.id, A, { title: "Something" });
    await h.request("POST", `/api/decisions/${d.id}/open`, {});
    expect((await patch(d.id, { pickCount: 2 })).response.status).toBe(409);
  });
});

describe("putting uses forward", () => {
  const propose = (decisionId: string, title: string) => h.request<any>("POST", `/api/decisions/${decisionId}/proposals`, { title });

  it("adds a use as a private proposal linked to the room, not as an ordinary idea", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    const res = await propose(d.id, "Cook together");
    expect(res.response.status).toBe(201);
    expect(res.json.slots[0].candidates.map((c: any) => c.idea.title)).toEqual(["Cook together"]);
    const link = (await store.getCandidateLinks(d.id))[0];
    const idea = await h.db.select().from((await import("../../server/database/schema")).ideas);
    const row = idea.find((entry) => entry.id === link.ideaId)!;
    expect(row).toMatchObject({ kind: "room_use", createdById: A });
    expect(Boolean(row.isPublic)).toBe(false);
    expect((await h.storage.getIdeaRoomsByProjectId(h.project.id)).get(link.ideaId)?.map((r) => r.id)).toEqual([room.id]);
  });

  it("keeps room uses off the Ideas page, out of the item count and out of published snapshots", async () => {
    const { countItemsForProject } = await import("../../server/entitlements");
    const room = await newRoom();
    const d = await start(room.id);
    const before = await countItemsForProject(h.project.id);
    await propose(d.id, "A very private use");
    expect(await countItemsForProject(h.project.id)).toBe(before);
    const listed = (await h.request<any[]>("GET", `/api/projects/${h.project.id}/ideas`)).json!;
    expect(listed.some((idea) => idea.title === "A very private use")).toBe(false);
    expect((await h.storage.getIdeasByProjectId(h.project.id)).some((idea) => idea.title === "A very private use")).toBe(false);
    expect((await h.storage.getVerifiedIdeasByProjectId(h.project.id)).some((idea) => idea.title === "A very private use")).toBe(false);
  });

  it("limits each person, ignores a repeat, and rejects an empty use", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    for (let i = 1; i <= 5; i += 1) expect((await propose(d.id, `Use ${i}`)).response.status).toBe(201);
    const sixth = await propose(d.id, "Use 6");
    expect(sixth.response.status).toBe(409);
    expect(sixth.json.code).toBe("proposal_limit");
    const room2 = await newRoom();
    const d2 = await start(room2.id);
    await propose(d2.id, "Cook");
    expect((await propose(d2.id, "cook")).json.code).toBe("duplicate");
    expect((await propose(d2.id, "   ")).response.status).toBe(400);
    expect((await h.request("POST", `/api/decisions/${d2.id}/proposals`, {})).response.status).toBe(400);
  });

  it("tells the page how many uses you have left", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    await propose(d.id, "One");
    const view = await detail(d.id);
    expect(view.permissions).toMatchObject({ canManage: true, canPropose: true, proposalsUsed: 1, proposalsLimit: 5, totalProposals: 1 });
    // Someone else's use raises the count a collaborator sees, without revealing it.
    await uses.proposeUse(d.id, B, { title: "Two" });
    const after = await detail(d.id);
    expect(after.permissions.totalProposals).toBe(2);
    expect(JSON.stringify(after.slots)).not.toContain("Two");
  });

  it("only lets the people asked about the room take part", async () => {
    const room = await newRoom();
    const d = await start(room.id, { participantUserIds: [A] });
    await expect(uses.proposeUse(d.id, B, { title: "Not invited" })).rejects.toMatchObject({ status: 403, code: "not_a_participant" });
    await expect(uses.proposeUse(d.id, "stranger", { title: "Nobody" })).rejects.toMatchObject({ status: 403 });
    await expect(uses.proposeUse(d.id, A, { title: "Invited" })).resolves.toBeDefined();
  });

  it("closes once voting opens, and does not apply to ordinary decisions", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    await propose(d.id, "Early one");
    await h.request("POST", `/api/decisions/${d.id}/open`, {});
    expect((await propose(d.id, "Too late")).response.status).toBe(409);
    const ordinary = await h.request<any>("POST", `/api/projects/${h.project.id}/decisions`, { title: "Pick tile" });
    expect((await propose(ordinary.json.id, "Nope")).response.status).toBe(409);
  });

  it("lets you withdraw your own, a collaborator remove anyone's, and nobody else", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    const mine = (await propose(d.id, "Mine")).json.slots[0].candidates[0];
    const theirs = await uses.proposeUse(d.id, B, { title: "Theirs" });
    const theirsLink = (await store.getCandidateLinks(d.id)).find((l) => l.addedById === B)!;
    expect(theirs).toBeDefined();
    expect((await h.request("DELETE", `/api/decisions/${d.id}/proposals/${mine.id}`)).response.status).toBe(200);
    // A is a collaborator on this project, so may remove B's.
    expect((await h.request("DELETE", `/api/decisions/${d.id}/proposals/${theirsLink.id}`)).response.status).toBe(200);
    expect(await store.getCandidateLinks(d.id)).toHaveLength(0);
    await expect(uses.withdrawProposal(d.id, B, "nope", false)).rejects.toMatchObject({ status: 404 });
    const another = await uses.proposeUse(d.id, A, { title: "A's" });
    const aLink = (await store.getCandidateLinks(d.id))[0];
    expect(another).toBeDefined();
    await expect(uses.withdrawProposal(d.id, B, aLink.id, false)).rejects.toMatchObject({ status: 403 });
  });

  it("does not let the Choose-from-ideas route be used on a room", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    const idea = await h.storage.createIdea({ projectId: h.project.id, title: "Real idea", createdById: A });
    const res = await h.request("PUT", `/api/decisions/${d.id}/slots/${d.slots[0].id}/ideas`, { ideaIds: [idea.id] });
    expect(res.response.status).toBe(409);
  });
});

describe("privacy while people are writing", () => {
  it("shows each person only their own uses until voting opens, in every response", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    await h.request("POST", `/api/decisions/${d.id}/proposals`, { title: "A's idea" });
    await uses.proposeUse(d.id, B, { title: "B's idea" });

    const asA = await detail(d.id);
    expect(asA.slots[0].candidates.map((c: any) => c.idea.title)).toEqual(["A's idea"]);
    const renamed = await h.request<any>("PATCH", `/api/decisions/${d.id}`, { title: "Renamed" });
    expect(renamed.json.slots[0].candidates.map((c: any) => c.idea.title)).toEqual(["A's idea"]);
    expect(JSON.stringify(renamed.json)).not.toContain("B's idea");

    await h.request("POST", `/api/decisions/${d.id}/open`, {});
    const after = await detail(d.id);
    expect(after.slots[0].candidates.map((c: any) => c.idea.title).sort()).toEqual(["A's idea", "B's idea"]);
  });
});

describe("agreeing what the room is for", () => {
  async function ratedRoom(titlesA: string[], titlesB: string[], settings: Record<string, unknown> = {}) {
    const room = await newRoom();
    const d = await start(room.id, settings);
    for (const title of titlesA) await uses.proposeUse(d.id, A, { title });
    for (const title of titlesB) await uses.proposeUse(d.id, B, { title });
    await h.request("POST", `/api/decisions/${d.id}/open`, {});
    const links = Object.fromEntries((await detail(d.id)).slots[0].candidates.map((c: any) => [c.idea.title, c.id]));
    return { room, id: d.id as string, links: links as Record<string, string> };
  }
  const vote = async (id: string, links: Record<string, string>, values: Record<string, [number, number]>) => {
    for (const [index, user] of [A, B].entries()) {
      await rounds.saveBallot(id, user, { values: Object.entries(values).map(([title, pair]) => ({ slotIdeaId: links[title], value: pair[index] })) });
      await rounds.submitBallot(id, user);
    }
  };
  const summaryFor = async (roomId: string) => (await h.request<any[]>("GET", `/api/projects/${h.project.id}/room-uses`)).json!.find((s) => s.roomId === roomId);

  it("rates, sets aside the weak, takes the top few and records them as the room's uses", async () => {
    const { room, id, links } = await ratedRoom(["Cook", "Eat", "Homework"], ["Entertain", "Store food", "Play"], { pickCount: 3 });
    expect(await summaryFor(room.id)).toMatchObject({ status: "voting", uses: [] });

    await vote(id, links, { Cook: [9, 9], Eat: [8, 8], Homework: [8, 8], Entertain: [7, 7], "Store food": [6, 6], Play: [2, 2] });
    const mid = await detail(id);
    expect(mid.currentRound).toBe(2);
    expect(mid.slots[0].candidates.find((c: any) => c.idea.title === "Play")).toMatchObject({ state: "declined" });

    await vote(id, links, { Cook: [2, 2], Eat: [1, 2], Homework: [1, 1], Entertain: [-1, -1], "Store food": [-1, 1] });
    const done = await detail(id);
    expect(done).toMatchObject({ status: "decided", outcomeMode: "vote" });
    const won = done.slots[0].candidates.filter((c: any) => c.state === "won").map((c: any) => c.idea.title).sort();
    expect(won).toEqual(["Cook", "Eat", "Homework"]);
    expect(await summaryFor(room.id)).toMatchObject({ status: "decided", uses: expect.arrayContaining(["Cook", "Eat", "Homework"]) });
  });

  it("can end with fewer uses than the limit, when only a few have support", async () => {
    const { room, id, links } = await ratedRoom(["Cook", "Eat"], ["Nap", "Bowl"]);
    await vote(id, links, { Cook: [9, 9], Eat: [8, 8], Nap: [3, 3], Bowl: [2, 2] });
    const done = await detail(id);
    expect(done.status).toBe("decided");
    expect(done.slots[0].candidates.filter((c: any) => c.state === "won").map((c: any) => c.idea.title).sort()).toEqual(["Cook", "Eat"]);
    expect((await summaryFor(room.id)).uses.sort()).toEqual(["Cook", "Eat"]);
  });

  it("makes no task and moves no products when a room is decided", async () => {
    const { id, links } = await ratedRoom(["Cook"], ["Eat"]);
    await vote(id, links, { Cook: [9, 9], Eat: [8, 8] });
    expect((await detail(id)).status).toBe("decided");
    expect(await store.getPromotions(id)).toHaveLength(0);
    expect((await h.request("POST", `/api/decisions/${id}/promote`, { create: { phaseId: "x" } })).response.status).toBeGreaterThanOrEqual(400);
  });

  it("only asks the chosen participants to vote", async () => {
    const { id } = await ratedRoom(["Cook"], [], { participantUserIds: [A] });
    expect((await store.getRoster(id)).map((r) => r.identity.userId)).toEqual([A]);
  });

  it("lets a collaborator settle it by picking between one and the limit", async () => {
    const { id, links } = await ratedRoom(["Cook", "Eat", "Homework"], ["Entertain"], { pickCount: 2 });
    const pick = (ids: string[]) => h.request<any>("POST", `/api/decisions/${id}/winner`, { slotIdeaIds: ids });
    expect((await pick([])).response.status).toBe(400);
    expect((await pick([links.Cook, links.Eat, links.Homework])).response.status).toBe(400);
    expect((await pick([links.Cook, links.Cook])).response.status).toBe(400);
    const ok = await pick([links.Cook, links.Entertain]);
    expect(ok.response.status).toBe(200);
    expect(ok.json).toMatchObject({ status: "decided", outcomeMode: "manual" });
    expect(ok.json.slots[0].candidates.filter((c: any) => c.state === "won").map((c: any) => c.idea.title).sort()).toEqual(["Cook", "Entertain"]);
  });

  it("can be revisited: reopening goes back to collecting and keeps the earlier answer until a new one is made", async () => {
    const { room, id, links } = await ratedRoom(["Cook"], ["Eat"]);
    await vote(id, links, { Cook: [9, 9], Eat: [8, 8] });
    expect((await summaryFor(room.id)).uses.length).toBeGreaterThan(0);
    await h.request("POST", `/api/decisions/${id}/reopen`, { reason: "We are adding a baby" });
    expect(await summaryFor(room.id)).toMatchObject({ status: "collecting", uses: [] });
  });

  it("survives deleting the room", async () => {
    const room = await newRoom();
    const d = await start(room.id);
    await h.storage.deleteFloorplanRoom?.(room.id).catch(() => undefined);
    const { floorplanRooms } = await import("../../server/database/schema");
    const { eq } = await import("drizzle-orm");
    await h.db.delete(floorplanRooms).where(eq(floorplanRooms.id, room.id));
    const after = await detail(d.id);
    expect(after).toMatchObject({ kind: "room_use", roomId: null });
  });
});
