import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let storage: typeof import("../../server/decision-storage").decisionStorage;

beforeAll(async () => {
  h = await startServerHarness("decisions");
  ({ decisionStorage: storage } = await import("../../server/decision-storage"));
  await h.signInAsDemo();
});

afterAll(async () => {
  await h?.close();
});

const projectUrl = (projectId = h.project.id) => `/api/projects/${projectId}/decisions`;
const idea = (title: string, projectId = h.project.id, createdById = h.ownerId) => h.storage.createIdea({ projectId, title, createdById });
const make = async (body: Record<string, unknown> = {}) => {
  const created = await h.request<any>("POST", projectUrl(), { title: "Pick the tile", ...body });
  expect(created.response.status, JSON.stringify(created.json)).toBe(201);
  return created.json;
};

async function otherProject(role?: "viewer") {
  const address = await h.storage.createAddress({ userId: "demo-collaborator", name: "Other house", street: "9 Elm", city: "Test", country: "US" });
  const project = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Other project", isPublic: false });
  if (role) await h.storage.createProjectMember({ projectId: project.id, userId: h.ownerId, role });
  return project;
}

describe("creating and reading decisions", () => {
  it("creates a decision with one default slot and every setting defaulted", async () => {
    const decision = await make({ description: "Which backsplash?" });
    expect(decision).toMatchObject({
      title: "Pick the tile",
      description: "Which backsplash?",
      status: "collecting",
      currentRound: 0,
      currentCycle: 1,
      version: 1,
      outcomeMode: null,
      combinationCount: 0,
    });
    expect(decision.slots).toHaveLength(1);
    expect(decision.slots[0]).toMatchObject({ name: "Choice", weight: 1, candidates: [] });
    expect(decision.settings).toMatchObject({ householdVoters: "members", ballotTarget: "ideas", privateUntilClose: true, promotion: "single_task" });
    expect(decision.settings.pools).toEqual({ guest: false, account: false, anonymous: false });
  });

  it("creates a composite decision with several named slots", async () => {
    const decision = await make({ title: "Kitchen palette", slots: [{ name: "Trim" }, { name: "Cabinets", weight: 2 }, { name: "Countertop" }] });
    expect(decision.slots.map((s: any) => [s.name, s.weight, s.sortOrder])).toEqual([["Trim", 1, 0], ["Cabinets", 2, 1], ["Countertop", 1, 2]]);
  });

  it("stores chosen settings and rejects invalid ones", async () => {
    const decision = await make({ settings: { householdVoters: "contributors", strongStanceCaps: { love: 2, scope: "slot" } } });
    expect(decision.settings.householdVoters).toBe("contributors");
    expect(decision.settings.strongStanceCaps).toEqual({ love: 2, cantLiveWith: null, scope: "slot" });
    for (const settings of [{ householdVoters: "everyone" }, { strongStanceCaps: { love: -1 } }]) {
      expect((await h.request("POST", projectUrl(), { title: "Bad", settings })).response.status).toBe(400);
    }
  });

  it("rejects a missing or oversized title, bad slots and a bad deadline", async () => {
    const bad = [
      {},
      { title: "   " },
      { title: "x".repeat(256) },
      { title: "ok", slots: [] },
      { title: "ok", slots: [{ name: "" }] },
      { title: "ok", slots: Array.from({ length: 11 }, (_, i) => ({ name: `s${i}` })) },
      { title: "ok", dueAt: "tomorrow" },
    ];
    for (const body of bad) expect((await h.request("POST", projectUrl(), body)).response.status, JSON.stringify(body)).toBe(400);
  });

  it("lists decisions with counts and returns one in full", async () => {
    const decision = await make({ title: "Listed decision" });
    const a = await idea("List A");
    await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`, { ideaIds: [a.id] });
    const listed = (await h.request<any[]>("GET", projectUrl())).json!.find((d) => d.id === decision.id);
    expect(listed).toMatchObject({ title: "Listed decision", status: "collecting", slotCount: 1, candidateCount: 1 });
    const detail = (await h.request<any>("GET", `/api/decisions/${decision.id}`)).json;
    expect(detail.permissions).toEqual({ canManage: true });
    expect(detail.slots[0].candidates[0]).toMatchObject({ ideaId: a.id, state: "candidate", idea: { title: "List A" } });
    expect((await h.request("GET", "/api/decisions/nope")).response.status).toBe(404);
  });

  it("records who created it in the event log", async () => {
    const decision = await make();
    const events = (await h.request<any[]>("GET", `/api/decisions/${decision.id}/events`)).json!;
    expect(events.map((e) => e.type)).toEqual(["created"]);
    expect(events[0].actorUserId).toBe(h.ownerId);
  });
});

describe("editing", () => {
  it("changes title, description and deadline at any time but settings only while collecting", async () => {
    const decision = await make();
    const patched = await h.request<any>("PATCH", `/api/decisions/${decision.id}`, { title: "Renamed", description: null, dueAt: "2030-01-02T03:04:05Z" });
    expect(patched.json).toMatchObject({ title: "Renamed", description: null });
    expect(patched.json.dueAt).toBe("2030-01-02T03:04:05.000Z");

    const settings = await h.request<any>("PATCH", `/api/decisions/${decision.id}`, { settings: { privateUntilClose: false } });
    expect(settings.json.settings.privateUntilClose).toBe(false);
    expect(settings.json.settings.householdVoters).toBe("members");

    await storage.updateDecision(decision.id, { status: "voting" });
    expect((await h.request("PATCH", `/api/decisions/${decision.id}`, { settings: { privateUntilClose: true } })).response.status).toBe(409);
    expect((await h.request("PATCH", `/api/decisions/${decision.id}`, { title: "Still renamable" })).response.status).toBe(200);
    expect((await h.request("PATCH", `/api/decisions/${decision.id}`, { title: "" })).response.status).toBe(400);
  });

  it("deletes a decision without touching its ideas", async () => {
    const decision = await make();
    const a = await idea("Survivor");
    await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`, { ideaIds: [a.id] });
    expect((await h.request("DELETE", `/api/decisions/${decision.id}`)).response.status).toBe(200);
    expect((await h.request("GET", `/api/decisions/${decision.id}`)).response.status).toBe(404);
    expect(await h.storage.getIdea(a.id)).toBeDefined();
  });

  it("keeps the decision when one of its ideas is deleted", async () => {
    const decision = await make();
    const a = await idea("Doomed");
    const b = await idea("Kept");
    await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`, { ideaIds: [a.id, b.id] });
    await h.storage.deleteIdea(a.id);
    const detail = (await h.request<any>("GET", `/api/decisions/${decision.id}`)).json;
    expect(detail.slots[0].candidates.map((c: any) => c.ideaId)).toEqual([b.id]);
  });
});

describe("slots", () => {
  it("adds, renames, reweights and removes slots but never the last one", async () => {
    const decision = await make();
    const added = await h.request<any>("POST", `/api/decisions/${decision.id}/slots`, { name: "Grout", weight: 3 });
    expect(added.response.status).toBe(201);
    const grout = added.json.slots.find((s: any) => s.name === "Grout");
    expect(grout).toMatchObject({ weight: 3, sortOrder: 1 });

    const renamed = await h.request<any>("PATCH", `/api/decisions/${decision.id}/slots/${grout.id}`, { name: "Grout colour", weight: 1.5 });
    expect(renamed.json.slots.find((s: any) => s.id === grout.id)).toMatchObject({ name: "Grout colour", weight: 1.5 });

    expect((await h.request("DELETE", `/api/decisions/${decision.id}/slots/${grout.id}`)).response.status).toBe(200);
    expect((await h.request("DELETE", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}`)).response.status).toBe(409);
  });

  it("caps slots at ten and refuses a slot from a different decision", async () => {
    const decision = await make({ slots: Array.from({ length: 10 }, (_, i) => ({ name: `s${i}` })) });
    expect((await h.request("POST", `/api/decisions/${decision.id}/slots`, { name: "eleventh" })).response.status).toBe(409);
    const other = await make();
    expect((await h.request("PATCH", `/api/decisions/${decision.id}/slots/${other.slots[0].id}`, { name: "x" })).response.status).toBe(404);
    expect((await h.request("DELETE", `/api/decisions/${decision.id}/slots/${other.slots[0].id}`)).response.status).toBe(404);
  });

  it("does not allow slot changes once voting has started", async () => {
    const decision = await make({ slots: [{ name: "a" }, { name: "b" }] });
    await storage.updateDecision(decision.id, { status: "voting" });
    expect((await h.request("POST", `/api/decisions/${decision.id}/slots`, { name: "late" })).response.status).toBe(409);
    expect((await h.request("DELETE", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}`)).response.status).toBe(409);
    expect((await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`, { ideaIds: [] })).response.status).toBe(409);
  });
});

describe("candidates", () => {
  it("sets a slot's candidates exactly, adding and removing only what changed", async () => {
    const decision = await make();
    const slotId = decision.slots[0].id;
    const [a, b, c] = [await idea("Cand A"), await idea("Cand B"), await idea("Cand C")];
    const url = `/api/decisions/${decision.id}/slots/${slotId}/ideas`;

    const first = await h.request<any>("PUT", url, { ideaIds: [a.id, b.id, a.id] });
    expect(first.json.decision.slots[0].candidates.map((x: any) => x.ideaId).sort()).toEqual([a.id, b.id].sort());
    const linkA = first.json.decision.slots[0].candidates.find((x: any) => x.ideaId === a.id).id;

    const second = await h.request<any>("PUT", url, { ideaIds: [a.id, c.id] });
    const ids = second.json.decision.slots[0].candidates.map((x: any) => x.ideaId).sort();
    expect(ids).toEqual([a.id, c.id].sort());
    // The link for an idea that stayed is the same row, so its ballots would survive.
    expect(second.json.decision.slots[0].candidates.find((x: any) => x.ideaId === a.id).id).toBe(linkA);
    expect(second.json.decision.combinationCount).toBe(2);
  });

  it("counts combinations across slots", async () => {
    const decision = await make({ slots: [{ name: "Trim" }, { name: "Cabinets" }] });
    const [t1, t2, c1, c2, c3] = await Promise.all(["t1", "t2", "c1", "c2", "c3"].map((n) => idea(`combo ${n}`)));
    await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`, { ideaIds: [t1.id, t2.id] });
    const res = await h.request<any>("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[1].id}/ideas`, { ideaIds: [c1.id, c2.id, c3.id] });
    expect(res.json.decision.combinationCount).toBe(6);
  });

  it("refuses ideas from another project, archived ideas, missing ideas and oversized lists", async () => {
    const decision = await make();
    const url = `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`;
    const foreign = await otherProject();
    const foreignIdea = await idea("Foreign", foreign.id, "demo-collaborator");
    expect((await h.request("PUT", url, { ideaIds: [foreignIdea.id] })).response.status).toBe(400);
    expect((await h.request("PUT", url, { ideaIds: ["missing"] })).response.status).toBe(400);
    expect((await h.request("PUT", url, { ideaIds: "all" })).response.status).toBe(400);
    expect((await h.request("PUT", url, { ideaIds: Array.from({ length: 26 }, (_, i) => `i${i}`) })).response.status).toBe(400);

    const archived = await idea("Archived");
    await h.request("POST", `/api/ideas/${archived.id}/archive`);
    expect((await h.request("PUT", url, { ideaIds: [archived.id] })).response.status).toBe(409);
  });

  it("does not let one idea sit in two slots of the same decision", async () => {
    const decision = await make({ slots: [{ name: "One" }, { name: "Two" }] });
    const a = await idea("Doubled");
    await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[0].id}/ideas`, { ideaIds: [a.id] });
    expect((await h.request("PUT", `/api/decisions/${decision.id}/slots/${decision.slots[1].id}/ideas`, { ideaIds: [a.id] })).response.status).toBe(409);
  });

  it("tells you, without blocking, when an idea is already in another open decision", async () => {
    const first = await make({ title: "First open" });
    const second = await make({ title: "Second open" });
    const shared = await idea("Shared idea");
    const fresh = await idea("Fresh idea");
    await h.request("PUT", `/api/decisions/${first.id}/slots/${first.slots[0].id}/ideas`, { ideaIds: [shared.id] });

    const res = await h.request<any>("PUT", `/api/decisions/${second.id}/slots/${second.slots[0].id}/ideas`, { ideaIds: [shared.id, fresh.id] });
    expect(res.response.status).toBe(200);
    expect(res.json.alsoIn).toEqual([{ ideaId: shared.id, decisionId: first.id, decisionTitle: "First open" }]);
    expect(res.json.decision.slots[0].candidates).toHaveLength(2);

    // Re-saving the same set is not news, and a decided decision no longer counts as open.
    const again = await h.request<any>("PUT", `/api/decisions/${second.id}/slots/${second.slots[0].id}/ideas`, { ideaIds: [shared.id, fresh.id] });
    expect(again.json.alsoIn).toEqual([]);
    await storage.updateDecision(first.id, { status: "decided" });
    const third = await make({ title: "Third" });
    const afterDecided = await h.request<any>("PUT", `/api/decisions/${third.id}/slots/${third.slots[0].id}/ideas`, { ideaIds: [shared.id] });
    expect(afterDecided.json.alsoIn.map((n: any) => n.decisionId)).toEqual([second.id]);
  });
});

describe("authorization", () => {
  it("denies another project's decisions in every route", async () => {
    const project = await otherProject();
    const foreign = await storage.createDecision({ projectId: project.id, title: "Private", settings: {} as never, createdById: "demo-collaborator" }, [{ name: "Choice" }]);
    const slot = (await storage.getSlots(foreign.id))[0];
    const denied = [
      await h.request("GET", projectUrl(project.id)),
      await h.request("POST", projectUrl(project.id), { title: "Injected" }),
      await h.request("GET", `/api/decisions/${foreign.id}`),
      await h.request("GET", `/api/decisions/${foreign.id}/events`),
      await h.request("PATCH", `/api/decisions/${foreign.id}`, { title: "Hijacked" }),
      await h.request("DELETE", `/api/decisions/${foreign.id}`),
      await h.request("POST", `/api/decisions/${foreign.id}/slots`, { name: "x" }),
      await h.request("PATCH", `/api/decisions/${foreign.id}/slots/${slot.id}`, { name: "x" }),
      await h.request("DELETE", `/api/decisions/${foreign.id}/slots/${slot.id}`),
      await h.request("PUT", `/api/decisions/${foreign.id}/slots/${slot.id}/ideas`, { ideaIds: [] }),
    ];
    for (const { response } of denied) expect(response.status).toBe(403);
    expect((await storage.getDecision(foreign.id))?.title).toBe("Private");
  });

  it("lets a Viewer read decisions but not change anything", async () => {
    const project = await otherProject("viewer");
    const decision = await storage.createDecision({ projectId: project.id, title: "Viewable", settings: {} as never, createdById: "demo-collaborator" }, [{ name: "Choice" }]);
    const slot = (await storage.getSlots(decision.id))[0];
    expect((await h.request("GET", projectUrl(project.id))).response.status).toBe(200);
    const viewed = await h.request<any>("GET", `/api/decisions/${decision.id}`);
    expect(viewed.response.status).toBe(200);
    expect(viewed.json.permissions).toEqual({ canManage: false });
    const denied = [
      await h.request("POST", projectUrl(project.id), { title: "Nope" }),
      await h.request("PATCH", `/api/decisions/${decision.id}`, { title: "Nope" }),
      await h.request("DELETE", `/api/decisions/${decision.id}`),
      await h.request("POST", `/api/decisions/${decision.id}/slots`, { name: "Nope" }),
      await h.request("PUT", `/api/decisions/${decision.id}/slots/${slot.id}/ideas`, { ideaIds: [] }),
    ];
    for (const { response } of denied) expect(response.status).toBe(403);
  });

  it("requires sign-in", async () => {
    const decision = await make();
    h.signOut();
    try {
      for (const { response } of [
        await h.request("GET", projectUrl()),
        await h.request("POST", projectUrl(), { title: "Anonymous" }),
        await h.request("GET", `/api/decisions/${decision.id}`),
        await h.request("PATCH", `/api/decisions/${decision.id}`, { title: "Anonymous" }),
        await h.request("DELETE", `/api/decisions/${decision.id}`),
      ]) {
        expect(response.status).toBe(401);
      }
    } finally {
      await h.signInAsDemo();
    }
    expect((await storage.getDecision(decision.id))?.title).toBe("Pick the tile");
  });
});
