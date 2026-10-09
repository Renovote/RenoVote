import { describe, expect, it } from "vitest";
import { isValidAdHocScore, isValidBallotValue, parseDecisionSettings, type Pool } from "../../contracts/decisions";
import {
  CombinationLimitError,
  classify,
  combinationKey,
  countCombinations,
  cullGroup,
  defaultEligibilityRules,
  enumerateCombinations,
  evaluateRound,
  isEligible,
  rankCombinations,
  resolvePoolWeights,
  scoreTargets,
  transition,
  IllegalTransitionError,
  type DecisionState,
  type EngineBallot,
  type EngineCandidate,
  type EngineSlot,
  type TargetScore,
} from "../../server/services/decisions";

const weights = resolvePoolWeights();

function ballot(voterId: string, slotIdeaId: string, value: number, extra: Partial<EngineBallot> = {}): EngineBallot {
  return { voterId, pool: "household", slotIdeaId, value, ...extra };
}

/** One ballot per voter for each [slotIdeaId, values[]] entry. */
function ballotsFor(entries: Record<string, number[]>, extra: Partial<EngineBallot> = {}): EngineBallot[] {
  return Object.entries(entries).flatMap(([slotIdeaId, values]) =>
    values.map((value, index) => ballot(`v${index + 1}`, slotIdeaId, value, extra)),
  );
}

const slots: EngineSlot[] = [
  { id: "s1", weight: 1 },
  { id: "s2", weight: 1 },
];

function candidates(overrides: Record<string, EngineCandidate["state"]> = {}): EngineCandidate[] {
  const base: Array<[string, string]> = [["t1", "s1"], ["t2", "s1"], ["t3", "s1"], ["c1", "s2"], ["c2", "s2"]];
  return base.map(([slotIdeaId, slotId]) => ({ slotIdeaId, slotId, state: overrides[slotIdeaId] ?? "candidate" }));
}

function score(key: string, partial: Partial<TargetScore> = {}): TargetScore {
  return { key, mean: 0, count: 3, weight: 3, byPool: {}, lowShare: 0, loveShare: 0, objectionShare: 0, ...partial };
}

describe("contracts", () => {
  it("defaults every decision setting so a quick decision needs no configuration", () => {
    const settings = parseDecisionSettings(undefined);
    expect(settings.householdVoters).toBe("members");
    expect(settings.pools).toEqual({ guest: false, account: false, anonymous: false });
    expect(settings.ballotTarget).toBe("ideas");
    expect(settings.strongStanceCaps).toEqual({ love: null, cantLiveWith: null, scope: "decision" });
    expect(settings.privateUntilClose).toBe(true);
    expect(settings.seedFromScores).toBe(true);
    expect(settings.deadlineMode).toBe("auto_close");
    expect(settings.lateBallots).toBe("accept");
    expect(settings.promotion).toBe("single_task");
    expect(settings.poolWeights).toEqual({ household: 1, guest: 1, account: 1, anonymous: 1 });
  });

  it("rejects a negative strong-stance cap but allows unlimited and zero", () => {
    expect(() => parseDecisionSettings({ strongStanceCaps: { love: -1 } })).toThrow();
    expect(parseDecisionSettings({ strongStanceCaps: { love: 0, cantLiveWith: 2, scope: "slot" } }).strongStanceCaps).toEqual({
      love: 0,
      cantLiveWith: 2,
      scope: "slot",
    });
  });

  it("validates ratings as 1-10 and stances as -2, -1, 1, 2 with no zero", () => {
    expect([0, 1, 10, 11, 5.5].map((v) => isValidBallotValue("rating", v))).toEqual([false, true, true, false, false]);
    expect([-2, -1, 0, 1, 2, 3].map((v) => isValidBallotValue("stance", v))).toEqual([true, true, false, true, true, false]);
    expect(isValidAdHocScore(7)).toBe(true);
    expect(isValidAdHocScore(0)).toBe(false);
  });
});

describe("scoring", () => {
  it("averages ballots per target and reports per-pool means", () => {
    const result = scoreTargets(
      [ballot("a", "t1", 10), ballot("b", "t1", 6), ballot("c", "t1", 2, { pool: "anonymous" })],
      weights,
      "rating",
    );
    const t1 = result.get("t1")!;
    expect(t1.mean).toBeCloseTo(6);
    expect(t1.count).toBe(3);
    expect(t1.byPool.household).toEqual({ mean: 8, count: 2 });
    expect(t1.byPool.anonymous).toEqual({ mean: 2, count: 1 });
  });

  it("weights pools when asked to", () => {
    const result = scoreTargets(
      [ballot("a", "t1", 10), ballot("b", "t1", 2, { pool: "anonymous" })],
      resolvePoolWeights({ anonymous: 0.5 }),
      "rating",
    );
    expect(result.get("t1")!.mean).toBeCloseTo((10 + 1) / 1.5);
  });

  it("ignores a pool weighted at zero", () => {
    const result = scoreTargets(
      [ballot("a", "t1", 8), ballot("b", "t1", 1, { pool: "anonymous" })],
      resolvePoolWeights({ anonymous: 0 }),
      "rating",
    );
    expect(result.get("t1")!.mean).toBe(8);
    expect(result.get("t1")!.count).toBe(1);
  });

  it("never counts late or invalidated ballots officially, but can add late ones for the record", () => {
    const ballots = [
      ballot("a", "t1", 8),
      ballot("b", "t1", 2, { isLate: true }),
      ballot("c", "t1", 1, { invalidated: true }),
    ];
    expect(scoreTargets(ballots, weights, "rating").get("t1")!.mean).toBe(8);
    expect(scoreTargets(ballots, weights, "rating", { includeLate: true }).get("t1")!.mean).toBe(5);
  });

  it("keeps the last ballot when a voter somehow has two for one target", () => {
    const result = scoreTargets([ballot("a", "t1", 2), ballot("a", "t1", 9)], weights, "rating");
    expect(result.get("t1")!.mean).toBe(9);
    expect(result.get("t1")!.count).toBe(1);
  });

  it("reports bottom-band share for ratings and love/objection shares for stances", () => {
    const rating = scoreTargets(ballotsFor({ t1: [1, 3, 8, 9] }), weights, "rating").get("t1")!;
    expect(rating.lowShare).toBeCloseTo(0.5);
    expect(rating.loveShare).toBe(0);
    const stance = scoreTargets(ballotsFor({ t1: [2, 2, -2, 1] }), weights, "stance").get("t1")!;
    expect(stance.loveShare).toBeCloseTo(0.5);
    expect(stance.objectionShare).toBeCloseTo(0.25);
    expect(stance.lowShare).toBe(0);
  });

  it("scores combination ballots under their combination key", () => {
    const key = combinationKey(["t1", "c1"]);
    const result = scoreTargets([{ voterId: "a", pool: "household", combinationKey: key, value: 2 }], weights, "stance");
    expect(result.get(key)!.mean).toBe(2);
  });
});

describe("cull", () => {
  const item = (key: string, mean: number | null, lowShare = 0) => ({ key, mean, lowShare });

  it("declines a candidate clearly below the rest of its slot", () => {
    const result = cullGroup([item("a", 9), item("b", 8), item("c", 2)]);
    expect(result.survivors).toEqual(["a", "b"]);
    expect(result.declined).toHaveLength(1);
    expect(result.declined[0]).toMatchObject({ key: "c", rule: "below_curve" });
    expect(result.declined[0].threshold).toBeGreaterThan(2);
  });

  it("does not cull a field that is too tight to separate", () => {
    const result = cullGroup([item("a", 7.8), item("b", 7.4), item("c", 7.0)]);
    expect(result.skipped).toBe("tight");
    expect(result.declined).toEqual([]);
    expect(result.survivors).toEqual(["a", "b", "c"]);
  });

  it("leaves a lone rated candidate alone", () => {
    expect(cullGroup([item("a", 3)])).toMatchObject({ survivors: ["a"], skipped: "too_few" });
  });

  it("can cull a slot down to one survivor when the gap is real", () => {
    expect(cullGroup([item("a", 9), item("b", 1)]).survivors).toEqual(["a"]);
  });

  it("declines a candidate most voters put in the bottom band, even if the curve would keep it", () => {
    const result = cullGroup([item("a", 9), item("b", 8.4, 0.6), item("c", 8.5), item("d", 8.6), item("e", 7)]);
    expect(result.declined.map((d) => [d.key, d.rule])).toEqual([["b", "low_majority"], ["e", "below_curve"]]);
    expect(result.survivors).toEqual(["a", "d", "c"]);
  });

  it("keeps the runner-up when culling would leave one survivor within reach of it", () => {
    const result = cullGroup([item("a", 9), item("b", 8.4, 0.6), item("c", 2, 0.8)]);
    expect(result.survivors).toEqual(["a", "b"]);
    expect(result.declined.map((d) => d.key)).toEqual(["c"]);
  });

  it("does not let a one-point gap between two ideas end the decision", () => {
    // 9 vs 8 is too close to separate at all.
    expect(cullGroup([item("a", 9), item("b", 8)])).toMatchObject({ survivors: ["a", "b"], declined: [], skipped: "tight" });
    // 9 vs 7 is separated enough to cull, but not decisively enough to leave one survivor.
    const close = cullGroup([item("a", 9), item("b", 7)]);
    expect(close.survivors).toEqual(["a", "b"]);
    expect(close.declined).toEqual([]);
    // 9 vs 6 is decisive.
    expect(cullGroup([item("a", 9), item("b", 6)])).toMatchObject({ survivors: ["a"] });
  });

  it("never declines everyone", () => {
    const result = cullGroup([item("a", 6, 0.6), item("b", 3, 0.9)]);
    expect(result.survivors).toEqual(["a"]);
    expect(result.declined.map((d) => d.key)).toEqual(["b"]);
  });

  it("never declines a candidate nobody rated", () => {
    const result = cullGroup([item("a", 9), item("b", 2), item("c", null)]);
    expect(result.survivors).toEqual(["a", "c"]);
    expect(result.declined.map((d) => d.key)).toEqual(["b"]);
  });

  it("is deterministic and breaks ties by key", () => {
    const first = cullGroup([item("b", 9), item("a", 9), item("c", 1)]);
    const second = cullGroup([item("c", 1), item("a", 9), item("b", 9)]);
    expect(first).toEqual(second);
    expect(first.survivors).toEqual(["a", "b"]);
  });
});

describe("combinations", () => {
  const groups = [
    { slotId: "s1", weight: 1, slotIdeaIds: ["a1", "a2"] },
    { slotId: "s2", weight: 1, slotIdeaIds: ["b1", "b2"] },
  ];

  it("counts and enumerates the product of survivors, with order-independent keys", () => {
    expect(countCombinations(groups)).toBe(4);
    expect(enumerateCombinations(groups)).toEqual([["a1", "b1"], ["a1", "b2"], ["a2", "b1"], ["a2", "b2"]]);
    expect(combinationKey(["b1", "a1"])).toBe(combinationKey(["a1", "b1"]));
    expect(countCombinations([])).toBe(0);
    expect(countCombinations([{ slotId: "s", weight: 1, slotIdeaIds: [] }])).toBe(0);
  });

  it("refuses to enumerate past the safety ceiling", () => {
    const big = Array.from({ length: 5 }, (_, i) => ({
      slotId: `s${i}`,
      weight: 1,
      slotIdeaIds: Array.from({ length: 6 }, (_, j) => `i${i}-${j}`),
    }));
    expect(countCombinations(big)).toBe(7776);
    expect(() => enumerateCombinations(big)).toThrow(CombinationLimitError);
  });

  it("ranks combinations by the slot-weighted mean of their ideas", () => {
    const scores = new Map<string, TargetScore>([
      ["a1", score("a1", { mean: 8 })],
      ["a2", score("a2", { mean: 6 })],
      ["b1", score("b1", { mean: 4 })],
      ["b2", score("b2", { mean: 9 })],
    ]);
    const equal = rankCombinations(groups, scores, "ideas");
    expect(equal.map((c) => [c.key, c.score])).toEqual([
      [combinationKey(["a1", "b2"]), 8.5],
      [combinationKey(["a2", "b2"]), 7.5],
      [combinationKey(["a1", "b1"]), 6],
      [combinationKey(["a2", "b1"]), 5],
    ]);

    const heavy = rankCombinations(
      [{ ...groups[0] }, { ...groups[1], weight: 3 }],
      scores,
      "ideas",
    );
    expect(heavy[0].score).toBeCloseTo(8.75);
    expect(heavy[1].score).toBeCloseTo(8.25);
  });

  it("lets a single-survivor slot with no ballots sit out without biasing the ranking", () => {
    const scores = new Map<string, TargetScore>([
      ["b1", score("b1", { mean: 4 })],
      ["b2", score("b2", { mean: 9 })],
    ]);
    const ranked = rankCombinations(
      [{ slotId: "s1", weight: 1, slotIdeaIds: ["a1"] }, groups[1]],
      scores,
      "ideas",
    );
    expect(ranked.map((c) => c.score)).toEqual([9, 4]);
  });

  it("scores a combinations target from direct ballots and skips unvoted combinations", () => {
    const key = combinationKey(["a1", "b2"]);
    const scores = new Map<string, TargetScore>([[key, score(key, { mean: 1.5 })]]);
    const ranked = rankCombinations(groups, scores, "combinations");
    expect(ranked).toEqual([{ key, slotIdeaIds: ["a1", "b2"], score: 1.5, checkKeys: [key] }]);
  });
});

describe("classify", () => {
  const ranked = (top: number, second?: number) => [
    { key: "top", slotIdeaIds: ["x"], score: top, checkKeys: ["x"] },
    ...(second === undefined ? [] : [{ key: "second", slotIdeaIds: ["y"], score: second, checkKeys: ["y"] }]),
  ];
  const scores = (x: Partial<TargetScore> = {}) => new Map([["x", score("x", x)], ["y", score("y")]]);

  it("calls a decisive lead with no objection a clear winner", () => {
    const result = classify(ranked(1.5, 0.5), 4, scores());
    expect(result).toMatchObject({ kind: "clear", winnerKey: "top", runnerUpKey: "second" });
    expect(result.margin).toBeCloseTo(0.25);
  });

  it("treats a lead of exactly the winner margin as clear", () => {
    expect(classify(ranked(1.0, 0.6), 4, scores()).kind).toBe("clear");
  });

  it("calls a small lead a tie", () => {
    const result = classify(ranked(1.2, 1.1), 4, scores());
    expect(result).toMatchObject({ kind: "tie", winnerKey: null, reasons: ["margin_too_small"] });
  });

  it("calls a polarized leader a split even with a big margin", () => {
    const result = classify(ranked(1.5, -1), 4, scores({ loveShare: 0.3, objectionShare: 0.3 }));
    expect(result.kind).toBe("split");
    expect(result.winnerKey).toBeNull();
    expect(result.reasons).toEqual(["polarized:x"]);
  });

  it("calls a leader too many people object to a split", () => {
    const result = classify(ranked(1.5, -1), 4, scores({ objectionShare: 0.25 }));
    expect(result).toMatchObject({ kind: "split", reasons: ["objection:x"] });
  });

  it("accepts an objection share at the allowed limit", () => {
    expect(classify(ranked(1.5, -1), 4, scores({ objectionShare: 0.2 })).kind).toBe("clear");
  });

  it("treats a single combination as a clear winner and no ballots as no result", () => {
    expect(classify(ranked(1), 4, scores()).kind).toBe("clear");
    expect(classify([], 4, new Map())).toMatchObject({ kind: "tie", winnerKey: null, reasons: ["no_ballots"] });
  });
});

describe("evaluateRound", () => {
  const base = { slots, poolWeights: weights, target: "ideas" as const };

  it("round 1 culls each slot and advances when more than one idea survives somewhere", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 1,
      method: "rating",
      candidates: candidates(),
      ballots: ballotsFor({ t1: [9, 9, 8], t2: [8, 8, 9], t3: [2, 1, 2], c1: [9, 8, 9], c2: [3, 2, 2] }),
    });
    expect(result.outcome).toBe("advance");
    expect(result.winnerKey).toBeNull();
    expect(result.survivorsBySlot).toEqual({ s1: ["t1", "t2"], s2: ["c1"] });
    expect(result.cull!.declined.map((d) => [d.slotId, d.key])).toEqual([["s1", "t3"], ["s2", "c2"]]);
    expect(result.ranked[0].key).toBe(combinationKey(["t1", "c1"]));
  });

  it("round 1 decides automatically when every slot is down to one idea", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 1,
      method: "rating",
      candidates: candidates(),
      ballots: ballotsFor({ t1: [9, 9, 8], t2: [2, 2, 3], t3: [2, 1, 2], c1: [9, 8, 9], c2: [3, 2, 2] }),
    });
    expect(result.outcome).toBe("auto_decided");
    expect(result.winnerKey).toBe(combinationKey(["t1", "c1"]));
  });

  it("a single candidate per slot is decided without any ballots", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 1,
      method: "rating",
      candidates: candidates({ t2: "declined", t3: "declined", c2: "declined" }),
      ballots: [],
    });
    expect(result.outcome).toBe("auto_decided");
    expect(result.winnerKey).toBe(combinationKey(["t1", "c1"]));
  });

  it("round 1 always rates ideas, whatever ballot target is requested", () => {
    const result = evaluateRound({
      ...base,
      target: "combinations",
      roundNumber: 1,
      method: "rating",
      candidates: candidates(),
      ballots: ballotsFor({ t1: [9, 9, 8], t2: [8, 8, 9], t3: [2, 1, 2], c1: [9, 8, 9], c2: [3, 2, 2] }),
    });
    expect(result.outcome).toBe("advance");
  });

  const shortlist = candidates({ t3: "declined", c2: "declined" });

  it("a shortlist round with a decisive lead is clear and names the winner", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 2,
      method: "stance",
      candidates: shortlist,
      ballots: ballotsFor({ t1: [2, 1, 1], t2: [-1, -1, 1] }),
    });
    expect(result.outcome).toBe("clear");
    expect(result.winnerKey).toBe(combinationKey(["t1", "c1"]));
    expect(result.classification!.kind).toBe("clear");
  });

  it("a shortlist round that is level is no clear winner (tie)", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 2,
      method: "stance",
      candidates: shortlist,
      ballots: ballotsFor({ t1: [1, 1, 1], t2: [1, 1, 2] }),
    });
    expect(result.outcome).toBe("no_clear");
    expect(result.classification!.kind).toBe("tie");
    expect(result.winnerKey).toBeNull();
  });

  it("a shortlist round with a polarized leader is a split", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 2,
      method: "stance",
      candidates: shortlist,
      ballots: ballotsFor({ t1: [2, 2, -2], t2: [1, -1, -1] }),
    });
    expect(result.outcome).toBe("no_clear");
    expect(result.classification!.kind).toBe("split");
  });

  it("official results ignore late ballots but the record still shows them", () => {
    const result = evaluateRound({
      ...base,
      roundNumber: 2,
      method: "stance",
      candidates: shortlist,
      ballots: [
        ...ballotsFor({ t1: [2, 1, 1], t2: [-1, -1, 1] }),
        ballot("v4", "t1", -2, { isLate: true }),
      ],
    });
    expect(result.outcome).toBe("clear");
    expect(result.ranked[0].score).toBeCloseTo(4 / 3);
    const lateTop = result.rankedWithLate.find((c) => c.key === combinationKey(["t1", "c1"]))!;
    expect(lateTop.score).toBeCloseTo(0.5);
    expect(result.scores.t1.count).toBe(3);
  });

  it("ranks whole combinations when the shortlist ballot target is combinations", () => {
    const best = combinationKey(["t1", "c1"]);
    const worst = combinationKey(["t2", "c2"]);
    const result = evaluateRound({
      ...base,
      target: "combinations",
      roundNumber: 2,
      method: "stance",
      candidates: candidates({ t3: "declined" }),
      ballots: [
        ...["v1", "v2", "v3"].map((voterId, i) => ({ voterId, pool: "household" as Pool, combinationKey: best, value: [2, 2, 1][i] })),
        ...["v1", "v2", "v3"].map((voterId, i) => ({ voterId, pool: "household" as Pool, combinationKey: worst, value: [-1, -1, 1][i] })),
      ],
    });
    expect(result.combinationCount).toBe(4);
    expect(result.outcome).toBe("clear");
    expect(result.winnerKey).toBe(best);
  });

  it("rejects a slot with nothing in play and an unmanageable number of combinations", () => {
    expect(() =>
      evaluateRound({
        ...base,
        roundNumber: 1,
        method: "rating",
        candidates: candidates({ c1: "declined", c2: "declined" }),
        ballots: [],
      }),
    ).toThrow(/no candidates/);

    const bigSlots = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, weight: 1 }));
    const bigCandidates = bigSlots.flatMap((slot) =>
      Array.from({ length: 6 }, (_, j) => ({ slotIdeaId: `${slot.id}-${j}`, slotId: slot.id, state: "candidate" as const })),
    );
    expect(() =>
      evaluateRound({ slots: bigSlots, candidates: bigCandidates, ballots: [], poolWeights: weights, roundNumber: 2, method: "stance", target: "ideas" }),
    ).toThrow(CombinationLimitError);
  });

  it("is deterministic regardless of ballot order", () => {
    const ballots = ballotsFor({ t1: [9, 9, 8], t2: [8, 8, 9], t3: [2, 1, 2], c1: [9, 8, 9], c2: [3, 2, 2] });
    const input = { ...base, roundNumber: 1, method: "rating" as const, candidates: candidates() };
    const forward = evaluateRound({ ...input, ballots });
    const reversed = evaluateRound({ ...input, ballots: [...ballots].reverse() });
    expect(reversed.survivorsBySlot).toEqual(forward.survivorsBySlot);
    expect(reversed.ranked).toEqual(forward.ranked);
  });
});

describe("decision lifecycle", () => {
  const collecting: DecisionState = { status: "collecting", currentRound: 0, cycle: 1 };

  it("opens round 1 as a rating round", () => {
    expect(transition(collecting, { type: "open" })).toEqual({
      state: { status: "voting", currentRound: 1, cycle: 1 },
      openRound: { number: 1, method: "rating" },
      outcomeMode: null,
    });
  });

  it("round 1 either decides automatically or advances to a shortlist round", () => {
    const voting1: DecisionState = { status: "voting", currentRound: 1, cycle: 1 };
    expect(transition(voting1, { type: "round_closed", outcome: "auto_decided" })).toMatchObject({
      state: { status: "decided" },
      outcomeMode: "automatic",
    });
    expect(transition(voting1, { type: "round_closed", outcome: "advance" })).toMatchObject({
      state: { status: "voting", currentRound: 2 },
      openRound: { number: 2, method: "stance" },
    });
  });

  it("round 2 decides on a clear winner and otherwise pauses to discuss", () => {
    const voting2: DecisionState = { status: "voting", currentRound: 2, cycle: 1 };
    expect(transition(voting2, { type: "round_closed", outcome: "clear" })).toMatchObject({
      state: { status: "decided" },
      outcomeMode: "vote",
    });
    expect(transition(voting2, { type: "round_closed", outcome: "no_clear" }).state.status).toBe("discussing");
  });

  it("discussing becomes round 3, and a failed round 3 waits for a final call", () => {
    const discussing: DecisionState = { status: "discussing", currentRound: 2, cycle: 1 };
    const round3 = transition(discussing, { type: "ready" });
    expect(round3).toMatchObject({ state: { status: "voting", currentRound: 3 }, openRound: { number: 3, method: "stance" } });
    expect(transition(round3.state, { type: "round_closed", outcome: "no_clear" }).state.status).toBe("needs_call");
    expect(transition(round3.state, { type: "round_closed", outcome: "clear" }).state.status).toBe("decided");
  });

  it("never runs a fourth round", () => {
    const needsCall: DecisionState = { status: "needs_call", currentRound: 3, cycle: 1 };
    expect(() => transition(needsCall, { type: "ready" })).toThrow(IllegalTransitionError);
    expect(() => transition(needsCall, { type: "open" })).toThrow(IllegalTransitionError);
  });

  it("the drawing board returns to collecting in a new cycle", () => {
    const needsCall: DecisionState = { status: "needs_call", currentRound: 3, cycle: 1 };
    expect(transition(needsCall, { type: "drawing_board" }).state).toEqual({ status: "collecting", currentRound: 0, cycle: 2 });
  });

  it("a collaborator can pick a winner manually in any state, including before any vote", () => {
    for (const status of ["collecting", "voting", "discussing", "needs_call", "decided"] as const) {
      expect(transition({ status, currentRound: status === "collecting" ? 0 : 2, cycle: 1 }, { type: "set_winner" })).toMatchObject({
        state: { status: "decided" },
        outcomeMode: "manual",
      });
    }
  });

  it("reopening a decided decision starts a new cycle", () => {
    const decided: DecisionState = { status: "decided", currentRound: 2, cycle: 1 };
    expect(transition(decided, { type: "reopen" }).state).toEqual({ status: "collecting", currentRound: 0, cycle: 2 });
    expect(() => transition(collecting, { type: "reopen" })).toThrow(IllegalTransitionError);
  });

  it("rejects moves that make no sense", () => {
    const voting1: DecisionState = { status: "voting", currentRound: 1, cycle: 1 };
    expect(() => transition(voting1, { type: "round_closed", outcome: "clear" })).toThrow(IllegalTransitionError);
    expect(() => transition(voting1, { type: "round_closed", outcome: "no_clear" })).toThrow(IllegalTransitionError);
    expect(() => transition({ status: "voting", currentRound: 2, cycle: 1 }, { type: "round_closed", outcome: "advance" })).toThrow(
      IllegalTransitionError,
    );
    expect(() => transition(collecting, { type: "round_closed", outcome: "clear" })).toThrow(IllegalTransitionError);
    expect(() => transition(voting1, { type: "open" })).toThrow(IllegalTransitionError);
  });
});

describe("eligibility", () => {
  it("lets every project role vote by default but nobody from the public pools", () => {
    const rules = defaultEligibilityRules(parseDecisionSettings({}));
    for (const role of ["owner", "manager", "collaborator", "viewer"] as const) {
      expect(isEligible(rules, { pool: "household", role })).toBe(true);
    }
    for (const pool of ["guest", "account", "anonymous"] as const) {
      expect(isEligible(rules, { pool })).toBe(false);
    }
    expect(isEligible(rules, { pool: "household", role: null })).toBe(false);
  });

  it("restricts the household to contributors when asked", () => {
    const rules = defaultEligibilityRules(parseDecisionSettings({ householdVoters: "contributors" }));
    expect(isEligible(rules, { pool: "household", role: "collaborator" })).toBe(true);
    expect(isEligible(rules, { pool: "household", role: "viewer" })).toBe(false);
  });

  it("opens public pools only when switched on, and a further rule can still say no", () => {
    const settings = parseDecisionSettings({ pools: { anonymous: true } });
    const rules = defaultEligibilityRules(settings);
    expect(isEligible(rules, { pool: "anonymous" })).toBe(true);
    expect(isEligible(rules, { pool: "guest" })).toBe(false);
    const noKidsInSlot = (voter: { pool: string }, ctx: { slotId?: string }) => !(ctx.slotId === "parents-room" && voter.pool === "anonymous");
    expect(isEligible([...rules, noKidsInSlot], { pool: "anonymous" }, { slotId: "parents-room" })).toBe(false);
  });
});


describe("picking the top few (what a room is for)", () => {
  const one: EngineSlot[] = [{ id: "s", weight: 1 }];
  const cands = (names: string[], declined: string[] = []): EngineCandidate[] =>
    names.map((slotIdeaId) => ({ slotIdeaId, slotId: "s", state: declined.includes(slotIdeaId) ? "declined" : "candidate" }));
  const run = (method: "rating" | "stance", pickCount: number, names: string[], values: Record<string, number[]>) =>
    evaluateRound({ roundNumber: method === "rating" ? 1 : 2, method, target: "ideas", slots: one, candidates: cands(names), ballots: ballotsFor(values), poolWeights: weights, pickCount });

  it("sets aside weak uses in the rating round and advances when more than the limit remain", () => {
    const result = run("rating", 5, ["a", "b", "c", "d", "e", "f", "g"], { a: [9, 9, 9], b: [8, 8, 8], c: [8, 8, 8], d: [7, 7, 7], e: [7, 7, 7], f: [6, 6, 6], g: [2, 1, 2] });
    expect(result.outcome).toBe("advance");
    expect(result.survivorsBySlot.s).toHaveLength(6);
    expect(result.cull!.declined.map((d) => d.key)).toEqual(["g"]);
    expect(result.winnerKeys).toEqual([]);
  });

  it("finishes early with fewer than the limit when only a few uses have support", () => {
    const result = run("rating", 5, ["a", "b", "c", "d"], { a: [9, 9, 9], b: [8, 8, 8], c: [3, 3, 3], d: [2, 2, 2] });
    expect(result.outcome).toBe("auto_decided");
    expect(result.winnerKeys).toEqual(["a", "b"]);
  });

  it("drops a use that survives the curve but is not actually liked", () => {
    // 6 and 5.5 survive a gentle curve, but the field is led by two strong ones; below 5 is unsupported.
    const result = run("rating", 5, ["a", "b", "c", "d"], { a: [9, 9, 9], b: [9, 9, 9], c: [5, 6, 5], d: [4, 4, 4] });
    expect(result.winnerKeys).not.toContain("d");
    const reasons = Object.fromEntries(result.cull!.declined.map((d) => [d.key, d.rule]));
    expect(reasons.d).toMatch(/below_curve|below_threshold/);
  });

  it("never auto-decides when nothing is supported; it sends the options to the shortlist", () => {
    const result = run("rating", 5, ["a", "b", "c"], { a: [4, 4, 4], b: [3, 4, 3], c: [3, 3, 3] });
    expect(result.outcome).toBe("advance");
    expect(result.winnerKeys).toEqual([]);
    expect(result.cull!.declined).toEqual([]);
  });

  it("takes the top few in the shortlist when they clearly beat the rest", () => {
    const result = run("stance", 2, ["a", "b", "c", "d"], { a: [2, 1, 1], b: [1, 1, 1], c: [1, -1, 1], d: [-1, -1, -2] });
    expect(result.outcome).toBe("clear");
    expect(result.winnerKeys).toEqual(["a", "b"]);
    expect(result.classification!.kind).toBe("clear");
  });

  it("drops uses people are against, so the answer can be fewer than the limit", () => {
    const result = run("stance", 5, ["a", "b", "c"], { a: [2, 1, 1], b: [1, 1, 1], c: [-1, -1, -2] });
    expect(result.outcome).toBe("clear");
    expect(result.winnerKeys).toEqual(["a", "b"]);
  });

  it("is too close to call when the last use in and the first one out are level", () => {
    const result = run("stance", 2, ["a", "b", "c"], { a: [2, 2, 1], b: [1, 1, 1], c: [1, 1, 1] });
    expect(result.outcome).toBe("no_clear");
    expect(result.classification).toMatchObject({ kind: "tie", reasons: ["boundary_too_close"] });
    expect(result.winnerKeys).toEqual([]);
  });

  it("calls it a split when one of the chosen uses divides people", () => {
    const result = run("stance", 3, ["a", "b"], { a: [2, 2, -2], b: [1, 1, 1] });
    expect(result.classification!.kind).toBe("split");
    expect(result.classification!.reasons[0]).toMatch(/^polarized:/);
  });

  it("has no answer when nobody supports any use", () => {
    const result = run("stance", 3, ["a", "b"], { a: [-1, -1, -1], b: [-1, -2, -1] });
    expect(result.classification).toMatchObject({ kind: "tie", reasons: ["nobody_supported"] });
    expect(result.winnerKeys).toEqual([]);
  });

  it("leaves ordinary one-winner decisions exactly as they were", () => {
    const result = evaluateRound({ slots, candidates: candidates({ t3: "declined", c2: "declined" }), ballots: ballotsFor({ t1: [2, 1, 1], t2: [-1, -1, 1] }), poolWeights: weights, roundNumber: 2, method: "stance", target: "ideas" });
    expect(result.winnerKeys).toEqual(result.winnerKey ? result.winnerKey.split("|") : []);
    expect(result.outcome).toBe("clear");
  });
});
