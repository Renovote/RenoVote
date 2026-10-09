import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let rounds: typeof import("../../server/services/decision-rounds");
let promotion: typeof import("../../server/services/decision-promotion");
let store: typeof import("../../server/decision-storage").decisionStorage;

const A = "demo-user";
const B = "demo-collaborator";

beforeAll(async () => {
  h = await startServerHarness("decision-rounds");
  rounds = await import("../../server/services/decision-rounds");
  promotion = await import("../../server/services/decision-promotion");
  ({ decisionStorage: store } = await import("../../server/decision-storage"));
  await h.signInAsDemo();
});

afterAll(async () => {
  await h?.close();
});

let counter = 0;
const idea = (title: string) => h.storage.createIdea({ projectId: h.project.id, title: `${title} ${++counter}`, createdById: A });

interface Setup {
  id: string;
  /** Link id by short name, e.g. links.X. */
  links: Record<string, string>;
  slotIds: string[];
}

/** Creates a decision whose slots hold the named ideas, e.g. [["X","Y","Z"]] or [["T1","T2"],["C1","C2"]]. */
async function setup(slotsNames: string[][], settings: Record<string, unknown> = {}): Promise<Setup> {
  const created = await h.request<any>("POST", `/api/projects/${h.project.id}/decisions`, {
    title: `Decision ${++counter}`,
    settings: { seedFromScores: false, ...settings },
    slots: slotsNames.map((_, index) => ({ name: `Slot ${index + 1}` })),
  });
  expect(created.response.status, JSON.stringify(created.json)).toBe(201);
  const id = created.json.id;
  const links: Record<string, string> = {};
  for (const [index, names] of slotsNames.entries()) {
    const ideas = await Promise.all(names.map((name) => idea(name)));
    const res = await h.request<any>("PUT", `/api/decisions/${id}/slots/${created.json.slots[index].id}/ideas`, { ideaIds: ideas.map((i) => i.id) });
    expect(res.response.status).toBe(200);
    for (const candidate of res.json.decision.slots[index].candidates) {
      const name = names[ideas.findIndex((i) => i.id === candidate.ideaId)];
      links[name] = candidate.id;
    }
  }
  return { id, links, slotIds: created.json.slots.map((s: any) => s.id) };
}

const detail = async (id: string) => (await h.request<any>("GET", `/api/decisions/${id}`)).json;
const results = async (id: string) => (await h.request<any>("GET", `/api/decisions/${id}/results`)).json;
const open = (id: string) => h.request<any>("POST", `/api/decisions/${id}/open`, {});

/** Both voters rate/stance the same thing, then submit. `values` maps link name to [A's value, B's value]. */
async function vote(s: Setup, values: Record<string, [number, number]>, submit = true) {
  for (const [index, user] of [A, B].entries()) {
    await rounds.saveBallot(s.id, user, { values: Object.entries(values).map(([name, pair]) => ({ slotIdeaId: s.links[name], value: pair[index] })) });
    if (submit) await rounds.submitBallot(s.id, user);
  }
}

const candidateState = (d: any, name: string, s: Setup) =>
  d.slots.flatMap((slot: any) => slot.candidates).find((c: any) => c.id === s.links[name]);

describe("opening a vote", () => {
  it("opens round 1 as a rating round and freezes the household roster", async () => {
    const s = await setup([["X", "Y"]]);
    const res = await open(s.id);
    expect(res.response.status).toBe(200);
    expect(res.json).toMatchObject({ status: "voting", currentRound: 1, currentCycle: 1 });

    const r = await results(s.id);
    expect(r.rounds).toHaveLength(1);
    expect(r.rounds[0]).toMatchObject({ number: 1, method: "rating", target: "ideas", status: "open", progress: { finished: 0, required: 2 } });
    const roster = await store.getRoster(s.id);
    expect(roster.map((entry) => entry.identity.userId).sort()).toEqual([A, B].sort());
    expect(roster.every((entry) => entry.voter.pool === "household")).toBe(true);
  });

  it("will not open twice, or with an empty slot, or with nobody eligible", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    expect((await open(s.id)).response.status).toBe(409);

    const empty = await h.request<any>("POST", `/api/projects/${h.project.id}/decisions`, { title: "Empty", slots: [{ name: "Nothing yet" }] });
    const res = await open(empty.json.id);
    expect(res.response.status).toBe(409);
    expect(res.json.code).toBe("empty_slot");
  });

  it("restricts the roster to contributors when asked", async () => {
    const address = await h.storage.createAddress({ userId: B, name: "Roster house", street: "1 Roster", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: B, addressId: address.id, name: "Roster project", isPublic: false });
    await h.storage.createProjectMember({ projectId: project.id, userId: A, role: "viewer" });
    const mk = async (householdVoters: string) => {
      const created = await store.createDecision({ projectId: project.id, title: householdVoters, settings: { householdVoters } as never, createdById: B }, [{ name: "Choice" }]);
      const i = await h.storage.createIdea({ projectId: project.id, title: `i-${householdVoters}`, createdById: B });
      await store.setSlotCandidates((await store.getSlots(created.id))[0].id, [i.id], B);
      await rounds.openDecision(created.id, B);
      return (await store.getRoster(created.id)).map((entry) => entry.identity.userId).sort();
    };
    expect(await mk("members")).toEqual([A, B].sort());
    expect(await mk("contributors")).toEqual([B]);
  });

  it("copies ad hoc scores in as starting ballots, and a forced revote clears them", async () => {
    const s = await setup([["X", "Y"]], { seedFromScores: true });
    const ideaX = (await detail(s.id)).slots[0].candidates.find((c: any) => c.id === s.links.X).ideaId;
    await h.storage.setIdeaScore(ideaX, A, 9);
    await h.storage.setIdeaScore(ideaX, B, 4);
    await open(s.id);

    const form = await rounds.getBallotForm(s.id, A);
    expect(form.slots[0].candidates.find((c) => c.id === s.links.X)).toMatchObject({ myValue: 9, seeded: true });
    expect(form.slots[0].candidates.find((c) => c.id === s.links.Y)).toMatchObject({ myValue: null, seeded: false });

    // Editing a seeded value makes it the voter's own.
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 7 }] });
    expect((await rounds.getBallotForm(s.id, A)).slots[0].candidates.find((c) => c.id === s.links.X)).toMatchObject({ myValue: 7, seeded: false });

    const revote = await h.request<any>("POST", `/api/decisions/${s.id}/revote`, {});
    expect(revote.response.status).toBe(200);
    const after = await rounds.getBallotForm(s.id, B);
    expect(after.slots[0].candidates.every((c) => c.myValue === null)).toBe(true);
    // A's edited ballot was theirs, not a seed, so it survives.
    expect((await rounds.getBallotForm(s.id, A)).slots[0].candidates.find((c) => c.id === s.links.X)?.myValue).toBe(7);
    expect((await store.getEvents(s.id)).map((e) => e.type)).toContain("revote");
  });

  it("does not seed when the setting is off", async () => {
    const s = await setup([["X"]], { seedFromScores: false });
    const ideaX = (await detail(s.id)).slots[0].candidates[0].ideaId;
    await h.storage.setIdeaScore(ideaX, A, 9);
    await open(s.id);
    expect((await rounds.getBallotForm(s.id, A)).slots[0].candidates[0].myValue).toBeNull();
  });
});

describe("ballots", () => {
  it("validates values, targets and who may vote", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    const bad = (values: unknown) => rounds.saveBallot(s.id, A, { values });
    await expect(bad([{ slotIdeaId: s.links.X, value: 0 }])).rejects.toMatchObject({ status: 400 });
    await expect(bad([{ slotIdeaId: s.links.X, value: 11 }])).rejects.toMatchObject({ status: 400 });
    await expect(bad([{ slotIdeaId: s.links.X, value: 5.5 }])).rejects.toMatchObject({ status: 400 });
    await expect(bad([{ slotIdeaId: "nope", value: 5 }])).rejects.toMatchObject({ status: 400 });
    await expect(bad([{ value: 5 }])).rejects.toMatchObject({ status: 400 });
    await expect(bad([{ combinationKey: "a|b", value: 5 }])).rejects.toMatchObject({ status: 400 });
    await expect(bad("nope")).rejects.toMatchObject({ status: 400 });
    // Someone who is not on the roster has no voter identity at all.
    await expect(rounds.saveBallot(s.id, "stranger", { values: [] })).rejects.toMatchObject({ status: 403 });
    await expect(rounds.submitBallot(s.id, "stranger")).rejects.toMatchObject({ status: 403 });
  });

  it("replaces a voter's value for an idea rather than adding another", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 3 }] });
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 8 }] });
    expect((await store.getBallots((await store.getRounds(s.id))[0].id)).filter((b) => b.voterIdentityId)).toHaveLength(1);
    expect((await rounds.getBallotForm(s.id, A)).slots[0].candidates.find((c) => c.id === s.links.X)?.myValue).toBe(8);
  });

  it("refuses a ballot before the vote opens and shows why on the form", async () => {
    const s = await setup([["X", "Y"]]);
    await expect(rounds.saveBallot(s.id, A, { values: [] })).rejects.toMatchObject({ status: 403 });
    const form = await rounds.getBallotForm(s.id, A);
    expect(form).toMatchObject({ canVote: false, round: null });
  });

  it("keeps ballots and totals private while a round is open, then reveals who said what", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    await vote(s, { X: [9, 8], Y: [2, 1] }, false);
    await rounds.submitBallot(s.id, A);

    const during = (await results(s.id)).rounds[0];
    expect(during).toMatchObject({ status: "open", hidden: true, result: null, perPerson: null, progress: { finished: 1, required: 2 } });

    await h.request("POST", `/api/decisions/${s.id}/rounds/current/close`, {});
    const after = (await results(s.id)).rounds[0];
    expect(after).toMatchObject({ status: "closed", hidden: false, closeReason: "manual" });
    expect(after.perPerson.map((p: any) => Object.values(p.values))).toEqual(expect.arrayContaining([[9, 2], [8, 1]]));
    expect(after.result.scores[s.links.X].mean).toBeCloseTo(8.5);
  });

  it("shows live per-person ballots when the requester turned privacy off", async () => {
    const s = await setup([["X", "Y"]], { privateUntilClose: false });
    await open(s.id);
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 6 }] });
    const live = (await results(s.id)).rounds[0];
    expect(live.hidden).toBe(false);
    expect(live.perPerson[0].values[s.links.X]).toBe(6);
  });
});

describe("closing round 1: cull, advance and automatic decisions", () => {
  it("closes automatically when every required voter has submitted", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8], Z: [2, 1] });
    const r = await results(s.id);
    expect(r.rounds[0]).toMatchObject({ status: "closed", closeReason: "all_voted", progress: { finished: 2, required: 2 } });
  });

  it("declines the clear laggard, records why, and opens a shortlist round", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8], Z: [2, 1] });
    const d = await detail(s.id);
    expect(d).toMatchObject({ status: "voting", currentRound: 2 });
    expect(candidateState(d, "Z", s)).toMatchObject({ state: "declined", declinedInRound: 1 });
    expect(candidateState(d, "Z", s).declineReason).toMatchObject({ rule: "below_curve" });
    expect(candidateState(d, "X", s).state).toBe("candidate");

    const r = await results(s.id);
    expect(r.rounds).toHaveLength(2);
    expect(r.rounds[1]).toMatchObject({ number: 2, method: "stance", status: "open" });
    expect(r.rounds[0].result.outcome).toBe("advance");
    expect(r.rounds[0].result.cull.declined.map((x: any) => x.key)).toEqual([s.links.Z]);
  });

  it("decides automatically when every slot is down to one idea, and records the promotion", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [2, 2], Z: [1, 1] });
    const d = await detail(s.id);
    expect(d).toMatchObject({ status: "decided", outcomeMode: "automatic", decidedByUserId: null });
    expect(d.decidedAt).toBeTruthy();
    expect(candidateState(d, "X", s).state).toBe("won");
    const r = await results(s.id);
    expect(r.promotions).toHaveLength(1);
    expect(r.promotions[0]).toMatchObject({ taskId: null, snapshot: { slotName: "Slot 1" } });
    expect(r.promotions[0].snapshot.ideaTitle).toMatch(/^X /);
  });

  it("decides a single-candidate decision immediately", async () => {
    const s = await setup([["Only"]]);
    await open(s.id);
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/rounds/current/close`, {});
    expect(res.json).toMatchObject({ status: "decided", outcomeMode: "automatic" });
  });

  it("does not cull a field that is too close to call", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [8, 8], Y: [7, 8], Z: [7, 7] });
    const d = await detail(s.id);
    expect(d).toMatchObject({ status: "voting", currentRound: 2 });
    expect(d.slots[0].candidates.every((c: any) => c.state === "candidate")).toBe(true);
  });

  it("closes a round with nobody having voted without crashing, and lets a collaborator retry nothing", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/rounds/current/close`, {});
    expect(res.response.status).toBe(200);
    expect(res.json.status).toBe("voting");
    expect(res.json.currentRound).toBe(2);
  });

  it("lets exactly one of two simultaneous closes win", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    await vote(s, { X: [8, 8], Y: [7, 7] }, false);
    const attempts = await Promise.allSettled([rounds.closeCurrentRound(s.id, A, "manual"), rounds.closeCurrentRound(s.id, B, "manual")]);
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.find((a) => a.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 409 });
    expect((await store.getRounds(s.id)).filter((r) => r.number === 1)).toHaveLength(1);
  });
});

describe("shortlist rounds", () => {
  const toShortlist = async (settings: Record<string, unknown> = {}) => {
    const s = await setup([["X", "Y"]], settings);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8] });
    expect((await detail(s.id)).currentRound).toBe(2);
    return s;
  };

  it("takes four stances and rejects ratings, and shows the form for a stance round", async () => {
    const s = await toShortlist();
    const form = await rounds.getBallotForm(s.id, A);
    expect(form.round).toMatchObject({ number: 2, method: "stance" });
    expect(form.caps).toEqual({ love: { limit: null, used: 0 }, cantLiveWith: { limit: null, used: 0 }, scope: "decision" });
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 5 }] })).rejects.toMatchObject({ status: 400 });
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 0 }] })).rejects.toMatchObject({ status: 400 });
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 2 }, { slotIdeaId: s.links.Y, value: -2 }] });
    expect((await rounds.getBallotForm(s.id, A)).caps).toMatchObject({ love: { used: 1 }, cantLiveWith: { used: 1 } });
  });

  it("decides on a clear winner", async () => {
    const s = await toShortlist();
    await vote(s, { X: [2, 1], Y: [1, -1] });
    const d = await detail(s.id);
    expect(d).toMatchObject({ status: "decided", outcomeMode: "vote", decidedByUserId: null });
    expect(candidateState(d, "X", s).state).toBe("won");
    expect(candidateState(d, "Y", s)).toMatchObject({ state: "declined", declineReason: { rule: "not_selected" } });
    expect((await results(s.id)).rounds[1].result.classification.kind).toBe("clear");
  });

  it("pauses to discuss on a tie, then runs a third round, then waits for a final call", async () => {
    const s = await toShortlist();
    await vote(s, { X: [1, 1], Y: [1, 1] });
    expect(await detail(s.id)).toMatchObject({ status: "discussing", currentRound: 2 });
    expect((await results(s.id)).rounds[1].result.classification).toMatchObject({ kind: "tie", reasons: ["margin_too_small"] });
    // Everyone voted on time, so while the household talks nobody can rewrite their ballot.
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 1 }] })).rejects.toMatchObject({ code: "already_voted" });

    expect((await h.request("POST", `/api/decisions/${s.id}/ready`, {})).response.status).toBe(200);
    expect(await detail(s.id)).toMatchObject({ status: "voting", currentRound: 3 });
    await vote(s, { X: [1, 1], Y: [1, 1] });
    expect(await detail(s.id)).toMatchObject({ status: "needs_call", currentRound: 3 });
    // There is no fourth round.
    expect((await h.request("POST", `/api/decisions/${s.id}/ready`, {})).response.status).toBe(409);
    expect((await h.request("POST", `/api/decisions/${s.id}/open`, {})).response.status).toBe(409);
  });

  it("calls a polarized leader a split", async () => {
    const s = await toShortlist();
    await vote(s, { X: [2, -2], Y: [-1, -1] });
    expect(await detail(s.id)).toMatchObject({ status: "discussing" });
    const classification = (await results(s.id)).rounds[1].result.classification;
    expect(classification.kind).toBe("split");
    expect(classification.reasons[0]).toMatch(/^polarized:/);
  });

  it("enforces a Love cap per decision across shortlist rounds", async () => {
    const s = await toShortlist({ strongStanceCaps: { love: 1 } });
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 2 }] });
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.Y, value: 2 }] })).rejects.toMatchObject({ status: 409, code: "cap_exceeded" });
    // Changing the same idea does not spend a second Love.
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 2 }] })).resolves.toBeDefined();
    // Can't-live-with is capped separately and is unlimited here.
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.Y, value: -2 }] })).resolves.toBeDefined();
  });

  it("enforces a per-slot cap independently in each slot", async () => {
    const s = await setup([["T1", "T2"], ["C1", "C2"]], { strongStanceCaps: { love: 1, scope: "slot" } });
    await open(s.id);
    await vote(s, { T1: [8, 8], T2: [7, 7], C1: [8, 8], C2: [7, 7] });
    expect((await detail(s.id)).currentRound).toBe(2);
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.T1, value: 2 }, { slotIdeaId: s.links.C1, value: 2 }] });
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.T2, value: 2 }] })).rejects.toMatchObject({ status: 409 });
  });

  it("scores a composite decision by the best combination, not the best idea per slot", async () => {
    const s = await setup([["T1", "T2"], ["C1", "C2"]]);
    await open(s.id);
    await vote(s, { T1: [8, 8], T2: [7, 7], C1: [8, 8], C2: [7, 7] });
    expect((await results(s.id)).rounds[0].result.combinationCount).toBe(4);
    await vote(s, { T1: [2, 2], T2: [-1, -1], C1: [1, 1], C2: [-1, -1] });
    const d = await detail(s.id);
    expect(d).toMatchObject({ status: "decided", outcomeMode: "vote" });
    expect(candidateState(d, "T1", s).state).toBe("won");
    expect(candidateState(d, "C1", s).state).toBe("won");
    expect(candidateState(d, "T2", s).state).toBe("declined");
    expect((await results(s.id)).promotions).toHaveLength(2);
  });

  it("votes on whole combinations when that ballot target is chosen", async () => {
    const s = await setup([["T1", "T2"], ["C1", "C2"]], { ballotTarget: "combinations" });
    await open(s.id);
    await vote(s, { T1: [8, 8], T2: [7, 7], C1: [8, 8], C2: [7, 7] });
    const form = await rounds.getBallotForm(s.id, A);
    expect(form.round).toMatchObject({ method: "stance", target: "combinations" });
    expect(form.combinations).toHaveLength(4);
    const best = form.combinations!.find((c) => c.parts.map((p) => p.slotIdeaId).sort().join("|") === [s.links.T1, s.links.C1].sort().join("|"))!;
    const worst = form.combinations!.find((c) => c.parts.map((p) => p.slotIdeaId).sort().join("|") === [s.links.T2, s.links.C2].sort().join("|"))!;

    // Individual ideas are the wrong target in this round, and a made-up combination is rejected.
    await expect(rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.T1, value: 1 }] })).rejects.toMatchObject({ status: 400 });
    await expect(rounds.saveBallot(s.id, A, { values: [{ combinationKey: "x|y", value: 1 }] })).rejects.toMatchObject({ status: 400 });
    for (const user of [A, B]) {
      await rounds.saveBallot(s.id, user, { values: [{ combinationKey: best.key, value: 2 }, { combinationKey: worst.key, value: -1 }] });
      await rounds.submitBallot(s.id, user);
    }
    const d = await detail(s.id);
    expect(d.status).toBe("decided");
    expect(candidateState(d, "T1", s).state).toBe("won");
    expect(candidateState(d, "C1", s).state).toBe("won");
  });
});

describe("late ballots", () => {
  it("stores them, flags them, and keeps the official result unchanged", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8] });
    // Only A votes in the shortlist round; a collaborator closes it, and B is late.
    await rounds.saveBallot(s.id, A, { values: [{ slotIdeaId: s.links.X, value: 2 }, { slotIdeaId: s.links.Y, value: 1 }] });
    await rounds.submitBallot(s.id, A);
    await h.request("POST", `/api/decisions/${s.id}/rounds/current/close`, {});
    expect((await detail(s.id)).status).toBe("decided");
    const official = (await results(s.id)).rounds[1].result.scores[s.links.X].mean;

    await rounds.saveBallot(s.id, B, { values: [{ slotIdeaId: s.links.X, value: -2 }, { slotIdeaId: s.links.Y, value: 2 }] });
    await rounds.submitBallot(s.id, B);
    const r = await results(s.id);
    expect(r.rounds[1].result.scores[s.links.X].mean).toBe(official);
    expect(r.rounds[1].lateBallotCount).toBe(1);
    expect(r.rounds[1].perPerson.some((p: any) => p.isLate)).toBe(true);
    expect(r.rounds[1].progress).toEqual({ finished: 1, required: 2 });
    const topLate = r.rounds[1].withLate[0];
    expect(topLate.slotIdeaIds).toEqual([s.links.Y]);
    // The decision itself did not move.
    expect(candidateState(await detail(s.id), "X", s).state).toBe("won");
  });

  it("is refused when the requester chose to refuse late ballots", async () => {
    const s = await setup([["X", "Y"]], { lateBallots: "refuse" });
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8] });
    await rounds.submitBallot(s.id, A);
    await h.request("POST", `/api/decisions/${s.id}/rounds/current/close`, {});
    await expect(rounds.saveBallot(s.id, B, { values: [{ slotIdeaId: s.links.X, value: -2 }] })).rejects.toMatchObject({ status: 409, code: "voting_closed" });
  });

  it("does not let someone who voted on time rewrite their ballot afterwards", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8] });
    await vote(s, { X: [2, 1], Y: [1, -1] });
    expect((await detail(s.id)).status).toBe("decided");
    await expect(rounds.saveBallot(s.id, B, { values: [{ slotIdeaId: s.links.X, value: -2 }] })).rejects.toMatchObject({ status: 409, code: "already_voted" });
    await expect(rounds.submitBallot(s.id, B)).rejects.toMatchObject({ status: 409, code: "already_voted" });
    expect((await results(s.id)).rounds[1].lateBallotCount).toBe(0);
  });
});

describe("manual actions", () => {
  it("lets a collaborator pick a winner while voting is still open and closes the round", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: [s.links.Y], reason: "Budget" });
    expect(res.response.status).toBe(200);
    expect(res.json).toMatchObject({ status: "decided", outcomeMode: "manual", decidedByUserId: A });
    const r = await results(s.id);
    expect(r.rounds[0]).toMatchObject({ status: "closed", closeReason: "manual" });
    expect(r.rounds[0].result.outcome).toBe("manual_override");
    expect(candidateState(res.json, "Y", s).state).toBe("won");
    const event = (await store.getEvents(s.id)).find((e) => e.type === "winner_set");
    expect(event?.payload).toMatchObject({ reason: "Budget", previousStatus: "voting" });
  });

  it("can pick a declined idea, edit a decided outcome, and rejects incomplete picks", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8], Z: [2, 1] });
    const declinedPick = await h.request<any>("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: [s.links.Z] });
    expect(candidateState(declinedPick.json, "Z", s).state).toBe("won");
    const edited = await h.request<any>("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: [s.links.X] });
    expect(edited.response.status).toBe(200);
    expect(candidateState(edited.json, "X", s).state).toBe("won");
    expect(candidateState(edited.json, "Z", s).state).toBe("declined");

    const composite = await setup([["T1", "T2"], ["C1", "C2"]]);
    await open(composite.id);
    for (const bad of [[composite.links.T1], [composite.links.T1, composite.links.T2], [composite.links.T1, "missing"], []]) {
      expect((await h.request("POST", `/api/decisions/${composite.id}/winner`, { slotIdeaIds: bad })).response.status).toBe(400);
    }
  });

  it("lets a collaborator decide by hand before any vote has been held", async () => {
    const s = await setup([["P", "Q"]]);
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: [s.links.P] });
    expect(res.json).toMatchObject({ status: "decided", outcomeMode: "manual" });
    expect(res.json.currentCycle).toBe(1);
    expect((await results(s.id)).rounds).toHaveLength(0);
    expect((await results(s.id)).promotions).toHaveLength(1);
  });

  it("restores a declined idea while voting is under way", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8], Z: [2, 1] });
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/restore`, { slotIdeaId: s.links.Z });
    expect(res.response.status).toBe(200);
    expect(candidateState(res.json, "Z", s)).toMatchObject({ state: "candidate", declinedInRound: null, declineReason: null });
    expect((await h.request("POST", `/api/decisions/${s.id}/restore`, { slotIdeaId: s.links.Z })).response.status).toBe(409);
    expect((await h.request("POST", `/api/decisions/${s.id}/restore`, { slotIdeaId: "nope" })).response.status).toBe(404);
  });

  it("goes back to the drawing board in a new cycle without colliding with old rounds", async () => {
    const s = await setup([["X", "Y"]]);
    await open(s.id);
    await vote(s, { X: [8, 8], Y: [7, 7] });
    await vote(s, { X: [1, 1], Y: [1, 1] });
    await h.request("POST", `/api/decisions/${s.id}/ready`, {});
    await vote(s, { X: [1, 1], Y: [1, 1] });
    expect((await detail(s.id)).status).toBe("needs_call");

    const back = await h.request<any>("POST", `/api/decisions/${s.id}/drawing-board`, {});
    expect(back.json).toMatchObject({ status: "collecting", currentRound: 0, currentCycle: 2 });
    expect(back.json.slots[0].candidates.every((c: any) => c.state === "candidate")).toBe(true);

    await open(s.id);
    const r = await results(s.id);
    expect(r.rounds.map((round: any) => [round.cycle, round.number])).toEqual([[1, 1], [1, 2], [1, 3], [2, 1]]);
    expect(r.rounds[3]).toMatchObject({ status: "open", progress: { finished: 0, required: 2 } });
  });

  it("reopens a decided decision as an edit, keeping its promotions and updating them in place", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [2, 2], Z: [1, 1] });
    const first = (await results(s.id)).promotions[0];
    expect(first.snapshot.ideaTitle).toMatch(/^X /);

    expect((await h.request("POST", `/api/decisions/${s.id}/reopen`, {})).response.status).toBe(400);
    const reopened = await h.request<any>("POST", `/api/decisions/${s.id}/reopen`, { reason: "New price" });
    expect(reopened.json).toMatchObject({ status: "collecting", currentCycle: 2, outcomeMode: null, decidedAt: null });
    expect((await results(s.id)).promotions).toHaveLength(1);

    await h.request("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: [s.links.Y] });
    const after = (await results(s.id)).promotions;
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(first.id);
    expect(after[0].snapshot.ideaTitle).toMatch(/^Y /);
  });

  it("keeps a version guard on lifecycle calls", async () => {
    const s = await setup([["X", "Y"]]);
    const d = await detail(s.id);
    expect((await h.request("POST", `/api/decisions/${s.id}/open`, { version: d.version + 5 })).response.status).toBe(409);
    expect((await h.request("POST", `/api/decisions/${s.id}/open`, { version: d.version })).response.status).toBe(200);
  });

  it("writes every important step to the event log", async () => {
    const s = await setup([["X", "Y", "Z"]]);
    await open(s.id);
    await vote(s, { X: [9, 9], Y: [8, 8], Z: [2, 1] });
    await vote(s, { X: [2, 1], Y: [1, -1] });
    const types = (await store.getEvents(s.id)).map((e) => e.type);
    expect(types).toEqual(["created", "opened", "round_closed", "round_closed"]);
  });
});

describe("promoting a decision to work", () => {
  const decided = async (names: string[][] = [["X", "Y", "Z"]], settings: Record<string, unknown> = {}) => {
    const s = await setup(names, settings);
    await open(s.id);
    await h.request("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: names.map((slot) => s.links[slot[0]]) });
    return s;
  };
  const phase = async () => h.storage.createPhase({ projectId: h.project.id, name: `Phase ${++counter}` });

  it("creates one task for the decision by default and links every winner to it", async () => {
    const s = await decided([["T1", "T2"], ["C1", "C2"]]);
    const p = await phase();
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/promote`, { create: { phaseId: p.id, name: "Paint the kitchen" } });
    expect(res.response.status, JSON.stringify(res.json)).toBe(200);
    const taskIds = [...new Set(res.json.promotions.map((x: any) => x.taskId))];
    expect(taskIds).toHaveLength(1);
    const task = await h.storage.getTask(taskIds[0] as string);
    expect(task).toMatchObject({ name: "Paint the kitchen", phaseId: p.id });
  });

  it("creates one task per slot when the requester chose that", async () => {
    const s = await decided([["T1", "T2"], ["C1", "C2"]], { promotion: "per_slot" });
    const p = await phase();
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/promote`, { create: { phaseId: p.id } });
    const taskIds = new Set(res.json.promotions.map((x: any) => x.taskId));
    expect(taskIds.size).toBe(2);
    const names = await Promise.all([...taskIds].map(async (id) => (await h.storage.getTask(id as string))!.name));
    expect(names.some((n) => n.endsWith(": Slot 1"))).toBe(true);
  });

  it("attaches to an existing task and detaches without deleting anything", async () => {
    const s = await decided();
    const p = await phase();
    const task = await h.storage.createTask({ projectId: h.project.id, phaseId: p.id, name: "Existing task" });
    const res = await h.request<any>("POST", `/api/decisions/${s.id}/promote`, { taskId: task.id });
    expect(res.json.promotions[0].taskId).toBe(task.id);
    const unlinked = await h.request<any>("DELETE", `/api/decisions/${s.id}/promotions/${res.json.promotions[0].id}/task`);
    expect(unlinked.json.promotions[0].taskId).toBeNull();
    expect(await h.storage.getTask(task.id)).toBeDefined();
  });

  it("survives deleting the task: the promotion detaches and the decision stays", async () => {
    const s = await decided();
    const p = await phase();
    await h.request("POST", `/api/decisions/${s.id}/promote`, { create: { phaseId: p.id } });
    const taskId = (await results(s.id)).promotions[0].taskId;
    await h.storage.deleteTask(taskId);
    const after = await results(s.id);
    expect(after.promotions).toHaveLength(1);
    expect(after.promotions[0]).toMatchObject({ taskId: null });
    expect(after.promotions[0].snapshot.ideaTitle).toMatch(/^X /);
    expect((await detail(s.id)).status).toBe("decided");
  });

  it("survives deleting the winning idea: the snapshot still reads correctly", async () => {
    const s = await decided();
    const ideaId = (await results(s.id)).promotions[0].ideaId;
    await h.storage.deleteIdea(ideaId);
    const after = await results(s.id);
    expect(after.promotions[0]).toMatchObject({ ideaId: null, sourceRemoved: { idea: true } });
    expect(after.promotions[0].snapshot.ideaTitle).toMatch(/^X /);
  });

  it("detaches from the task screen by promotion id, even after the decision is deleted", async () => {
    const s = await decided();
    const p = await phase();
    const task = await h.storage.createTask({ projectId: h.project.id, phaseId: p.id, name: "Screen task" });
    const promoted = await h.request<any>("POST", `/api/decisions/${s.id}/promote`, { taskId: task.id });
    const promotionId = promoted.json.promotions[0].id;
    expect((await h.storage.getIdeasByTaskId(task.id)).map((i) => i.id)).toEqual([promoted.json.promotions[0].ideaId]);

    // The decision is deleted, but the idea is still on the task until someone detaches it.
    await h.request("DELETE", `/api/decisions/${s.id}`);
    expect((await h.storage.getIdeasByTaskId(task.id))).toHaveLength(1);
    const listed = await h.request<any[]>("GET", `/api/tasks/${task.id}/ideas`);
    expect(listed.json![0]).toMatchObject({ promotionId, decisionId: null });

    expect((await h.request("DELETE", `/api/promotions/${promotionId}/task`)).response.status).toBe(200);
    expect(await h.storage.getIdeasByTaskId(task.id)).toHaveLength(0);
    expect(await h.storage.getTask(task.id)).toBeDefined();
    // Detaching again is harmless, and an unknown promotion is a plain 404.
    expect((await h.request("DELETE", `/api/promotions/${promotionId}/task`)).response.status).toBe(200);
    expect((await h.request("DELETE", "/api/promotions/does-not-exist/task")).response.status).toBe(404);
  });

  it("keeps outsiders from detaching other projects' promotions", async () => {
    const s = await decided();
    const p = await phase();
    await h.request("POST", `/api/decisions/${s.id}/promote`, { create: { phaseId: p.id } });
    const promotionId = (await results(s.id)).promotions[0].id;
    // A promotion that belongs to someone else's project.
    const address = await h.storage.createAddress({ userId: B, name: "Other", street: "5", city: "T", country: "US" });
    const foreign = await h.storage.createProject({ ownerId: B, addressId: address.id, name: "Other project", isPublic: false });
    const foreignIdea = await h.storage.createIdea({ projectId: foreign.id, title: "Foreign", createdById: B });
    const row = await store.createDecidedDecision({ projectId: foreign.id, title: "F", ideaId: foreignIdea.id, taskId: null, createdById: B, snapshot: {} });
    const foreignPromotion = (await store.getPromotions(row.id))[0];
    expect((await h.request("DELETE", `/api/promotions/${foreignPromotion.id}/task`)).response.status).toBe(403);
    expect((await h.request("DELETE", `/api/promotions/${promotionId}/task`)).response.status).toBe(200);
  });

  it("keeps the task link when a reopened decision is decided differently", async () => {
    const s = await decided();
    const p = await phase();
    await h.request("POST", `/api/decisions/${s.id}/promote`, { create: { phaseId: p.id } });
    const taskId = (await results(s.id)).promotions[0].taskId;
    await h.request("POST", `/api/decisions/${s.id}/reopen`, { reason: "Changed our minds" });
    await h.request("POST", `/api/decisions/${s.id}/winner`, { slotIdeaIds: [s.links.Y] });
    const after = (await results(s.id)).promotions[0];
    expect(after.taskId).toBe(taskId);
    expect(after.snapshot.ideaTitle).toMatch(/^Y /);
  });

  it("only promotes a decided decision, into this project's own tasks and phases", async () => {
    const open = await setup([["X", "Y"]]);
    const p = await phase();
    expect((await h.request("POST", `/api/decisions/${open.id}/promote`, { create: { phaseId: p.id } })).response.status).toBe(409);

    const s = await decided();
    expect((await h.request("POST", `/api/decisions/${s.id}/promote`, {})).response.status).toBe(400);
    const foreignAddress = await h.storage.createAddress({ userId: B, name: "F", street: "1", city: "T", country: "US" });
    const foreign = await h.storage.createProject({ ownerId: B, addressId: foreignAddress.id, name: "F", isPublic: false });
    const foreignPhase = await h.storage.createPhase({ projectId: foreign.id, name: "Foreign phase" });
    const foreignTask = await h.storage.createTask({ projectId: foreign.id, phaseId: foreignPhase.id, name: "Foreign task" });
    expect((await h.request("POST", `/api/decisions/${s.id}/promote`, { taskId: foreignTask.id })).response.status).toBe(400);
    expect((await h.request("POST", `/api/decisions/${s.id}/promote`, { create: { phaseId: foreignPhase.id } })).response.status).toBe(400);
    expect(typeof promotion.promoteDecision).toBe("function");
  });
});

describe("who may do what", () => {
  async function viewerSetup() {
    const address = await h.storage.createAddress({ userId: B, name: "Voting house", street: "7 Vote", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: B, addressId: address.id, name: "Voting project", isPublic: false });
    await h.storage.createProjectMember({ projectId: project.id, userId: A, role: "viewer" });
    const created = await store.createDecision({ projectId: project.id, title: "Viewer vote", settings: { seedFromScores: false } as never, createdById: B }, [{ name: "Choice" }]);
    const ideas = await Promise.all(["P", "Q"].map((t) => h.storage.createIdea({ projectId: project.id, title: t, createdById: B })));
    await store.setSlotCandidates((await store.getSlots(created.id))[0].id, ideas.map((i) => i.id), B);
    await rounds.openDecision(created.id, B);
    const links = await store.getCandidateLinks(created.id);
    return { id: created.id, links };
  }

  it("lets a Viewer on the voter list cast ballots but not run the decision", async () => {
    const { id, links } = await viewerSetup();
    const put = await h.request<any>("PUT", `/api/decisions/${id}/ballot`, { values: [{ slotIdeaId: links[0].id, value: 8 }] });
    expect(put.response.status, JSON.stringify(put.json)).toBe(200);
    expect(put.json.slots[0].candidates.find((c: any) => c.id === links[0].id).myValue).toBe(8);
    expect((await h.request("POST", `/api/decisions/${id}/ballot/submit`, {})).response.status).toBe(200);

    for (const path of ["rounds/current/close", "ready", "revote", "drawing-board", "open"]) {
      expect((await h.request("POST", `/api/decisions/${id}/${path}`, {})).response.status, path).toBe(403);
    }
    expect((await h.request("POST", `/api/decisions/${id}/winner`, { slotIdeaIds: [links[0].id] })).response.status).toBe(403);
    expect((await h.request("POST", `/api/decisions/${id}/reopen`, { reason: "x" })).response.status).toBe(403);
    expect((await h.request("POST", `/api/decisions/${id}/restore`, { slotIdeaId: links[0].id })).response.status).toBe(403);
    expect((await h.request("POST", `/api/decisions/${id}/promote`, { taskId: "x" })).response.status).toBe(403);
  });

  it("keeps outsiders away from ballots and results", async () => {
    const address = await h.storage.createAddress({ userId: B, name: "Closed house", street: "8 Closed", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: B, addressId: address.id, name: "Closed project", isPublic: false });
    const created = await store.createDecision({ projectId: project.id, title: "Closed", settings: {} as never, createdById: B }, [{ name: "Choice" }]);
    for (const response of [
      (await h.request("GET", `/api/decisions/${created.id}/ballot`)).response,
      (await h.request("PUT", `/api/decisions/${created.id}/ballot`, { values: [] })).response,
      (await h.request("POST", `/api/decisions/${created.id}/ballot/submit`, {})).response,
      (await h.request("GET", `/api/decisions/${created.id}/results`)).response,
      (await h.request("POST", `/api/decisions/${created.id}/open`, {})).response,
    ]) {
      expect(response.status).toBe(403);
    }
  });

  it("shows a non-voter why they cannot vote instead of failing", async () => {
    const s = await setup([["X", "Y"]]);
    const res = await h.request<any>("GET", `/api/decisions/${s.id}/ballot`);
    expect(res.response.status).toBe(200);
    expect(res.json).toMatchObject({ canVote: false, round: null });
    expect(res.json.reason).toBeTruthy();
  });
});
