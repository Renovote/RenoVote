import { type RoundMethod } from "../../../contracts/decisions";
import { classify } from "./classify";
import { combinationKey, countCombinations, rankCombinations, type SlotGroup } from "./combinations";
import { MAX_OBJECTION_SHARE, SELECTION_MIN_RATING, SPLIT_SHARE, STANCE_SPAN, WINNER_MARGIN, atLeast } from "./constants";
import { cullSlots, type CullResult } from "./cull";
import { scoreTargets } from "./scoring";
import type { Classification, RankedCombination, RoundEvaluationInput, RoundOutcome, TargetScore } from "./types";

export interface RoundEvaluation {
  outcome: RoundOutcome;
  /** Set when the round produced a winner (auto_decided or clear). */
  winnerKey: string | null;
  /** Every winning idea link: one per slot normally, or the top few for a "pick the top few" decision. */
  winnerKeys: string[];
  /** Shortlist rounds only. */
  classification: Classification | null;
  /** Rating round only: who was declined and why. */
  cull: CullResult | null;
  survivorsBySlot: Record<string, string[]>;
  ranked: RankedCombination[];
  /** The same ranking if late ballots were counted; the record shows both, but only `ranked` is official. */
  rankedWithLate: RankedCombination[];
  scores: Record<string, TargetScore>;
  combinationCount: number;
}

const toRecord = (scores: Map<string, TargetScore>) => Object.fromEntries(scores) as Record<string, TargetScore>;

function groupsFor(input: RoundEvaluationInput, survivorsBySlot: Record<string, string[]>): SlotGroup[] {
  return input.slots.map((slot) => ({
    slotId: slot.id,
    weight: slot.weight,
    slotIdeaIds: survivorsBySlot[slot.id] ?? [],
  }));
}

/**
 * Evaluates a closed round and says what happens next. Pure: the service loads
 * the ballots, calls this, then persists the result and applies the transition.
 *
 * Round 1 always rates individual ideas, culls each slot, and either finishes
 * (every slot down to one idea) or advances to the shortlist. Shortlist rounds
 * rank combinations, using the requested ballot target, and classify the result
 * as clear, tie or split.
 */
function evaluateRoundOne(input: RoundEvaluationInput): Omit<RoundEvaluation, "winnerKeys"> {
  const method: RoundMethod = input.method;
  const target = method === "rating" ? "ideas" : input.target;

  const active = input.candidates.filter((candidate) => candidate.state === "candidate");
  for (const slot of input.slots) {
    if (!active.some((candidate) => candidate.slotId === slot.id)) {
      throw new Error(`Slot ${slot.id} has no candidates in play.`);
    }
  }

  const scores = scoreTargets(input.ballots, input.poolWeights, method);
  const scoresWithLate = scoreTargets(input.ballots, input.poolWeights, method, { includeLate: true });

  let cull: CullResult | null = null;
  let survivorsBySlot: Record<string, string[]>;
  if (method === "rating") {
    cull = cullSlots(input.slots, input.candidates, scores);
    survivorsBySlot = cull.survivorsBySlot;
  } else {
    survivorsBySlot = {};
    for (const slot of input.slots) {
      survivorsBySlot[slot.id] = active.filter((candidate) => candidate.slotId === slot.id).map((candidate) => candidate.slotIdeaId);
    }
  }

  const groups = groupsFor(input, survivorsBySlot);
  const combinationCount = countCombinations(groups);
  const ranked = rankCombinations(groups, scores, target);
  const rankedWithLate = rankCombinations(groups, scoresWithLate, target);

  const allSingle = groups.every((group) => group.slotIdeaIds.length === 1);
  if (allSingle) {
    return {
      outcome: "auto_decided",
      winnerKey: combinationKey(groups.map((group) => group.slotIdeaIds[0])),
      classification: null,
      cull,
      survivorsBySlot,
      ranked,
      rankedWithLate,
      scores: toRecord(scores),
      combinationCount,
    };
  }

  if (method === "rating") {
    return {
      outcome: "advance",
      winnerKey: null,
      classification: null,
      cull,
      survivorsBySlot,
      ranked,
      rankedWithLate,
      scores: toRecord(scores),
      combinationCount,
    };
  }

  const classification = classify(ranked, STANCE_SPAN, scores);
  return {
    outcome: classification.kind === "clear" ? "clear" : "no_clear",
    winnerKey: classification.winnerKey,
    classification,
    cull: null,
    survivorsBySlot,
    ranked,
    rankedWithLate,
    scores: toRecord(scores),
    combinationCount,
  };
}


const meanOf = (scores: Map<string, TargetScore>, key: string) => scores.get(key)?.mean ?? null;

/**
 * A "pick the top few" decision: one slot, and up to `pickCount` options win. Options are dropped
 * for lack of support, so the answer can be fewer than the limit.
 */
function evaluateSelection(input: RoundEvaluationInput, pickCount: number): RoundEvaluation {
  const slot = input.slots[0];
  const active = input.candidates.filter((c) => c.state === "candidate" && c.slotId === slot.id).map((c) => c.slotIdeaId);
  if (active.length === 0) throw new Error(`Slot ${slot.id} has no candidates in play.`);

  const scores = scoreTargets(input.ballots, input.poolWeights, input.method);
  const scoresWithLate = scoreTargets(input.ballots, input.poolWeights, input.method, { includeLate: true });
  const byScore = (keys: string[], source: Map<string, TargetScore>) =>
    [...keys].sort((a, b) => (meanOf(source, b) ?? -Infinity) - (meanOf(source, a) ?? -Infinity) || a.localeCompare(b));
  const toRanked = (keys: string[], source: Map<string, TargetScore>): RankedCombination[] =>
    byScore(keys, source)
      .filter((key) => meanOf(source, key) !== null)
      .map((key) => ({ key, slotIdeaIds: [key], score: meanOf(source, key)!, checkKeys: [key] }));

  const base = { classification: null as Classification | null, cull: null as CullResult | null, scores: toRecord(scores), combinationCount: active.length };

  if (input.method === "rating") {
    const cull = cullSlots(input.slots, input.candidates, scores);
    const survivors = cull.survivorsBySlot[slot.id];
    // Support, not just rank: an option nobody rates well is not a use of the room. If nothing clears
    // the bar, the cull's survivors stand so the group still has something to talk about.
    const supported = survivors.filter((key) => (meanOf(scores, key) ?? 0) >= SELECTION_MIN_RATING);
    const kept = supported.length > 0 ? supported : survivors;
    const extra = survivors
      .filter((key) => !kept.includes(key))
      .map((key) => ({ key, slotId: slot.id, rule: "below_threshold" as const, mean: meanOf(scores, key) ?? 0, threshold: SELECTION_MIN_RATING, lowShare: scores.get(key)?.lowShare ?? 0 }));
    const merged: CullResult = { bySlot: cull.bySlot, survivorsBySlot: { [slot.id]: kept }, declined: [...cull.declined, ...extra] };
    // Never finish on options nobody supports: with no support at all, people get a shortlist round to react.
    const done = supported.length > 0 && kept.length <= pickCount;
    return {
      ...base,
      outcome: done ? "auto_decided" : "advance",
      winnerKey: null,
      winnerKeys: done ? byScore(kept, scores) : [],
      cull: merged,
      survivorsBySlot: { [slot.id]: kept },
      ranked: toRanked(kept, scores),
      rankedWithLate: toRanked(kept, scoresWithLate),
    };
  }

  // Shortlist: the top few with real support, unless the line between the last one in and the first one out is too thin.
  const supported = byScore(active, scores).filter((key) => (meanOf(scores, key) ?? 0) > 0);
  const top = supported.slice(0, pickCount);
  const reasons: string[] = [];
  for (const key of top) {
    const score = scores.get(key)!;
    if (atLeast(score.loveShare, SPLIT_SHARE) && atLeast(score.objectionShare, SPLIT_SHARE)) reasons.push(`polarized:${key}`);
    else if (score.objectionShare > MAX_OBJECTION_SHARE) reasons.push(`objection:${key}`);
  }
  let margin = 1;
  const edgeIn = top[top.length - 1];
  const edgeOut = supported[pickCount];
  if (edgeOut !== undefined) margin = ((meanOf(scores, edgeIn) ?? 0) - (meanOf(scores, edgeOut) ?? 0)) / STANCE_SPAN;

  let kind: Classification["kind"] = "clear";
  if (supported.length === 0) {
    kind = "tie";
    reasons.push("nobody_supported");
  } else if (reasons.length > 0) {
    kind = "split";
  } else if (edgeOut !== undefined && !atLeast(margin, WINNER_MARGIN)) {
    kind = "tie";
    reasons.push("boundary_too_close");
  }
  const clear = kind === "clear";
  return {
    ...base,
    outcome: clear ? "clear" : "no_clear",
    winnerKey: null,
    winnerKeys: clear ? top : [],
    classification: { kind, winnerKey: null, runnerUpKey: edgeOut ?? null, margin, reasons },
    survivorsBySlot: { [slot.id]: active },
    ranked: toRanked(active, scores),
    rankedWithLate: toRanked(active, scoresWithLate),
  };
}

export function evaluateRound(input: RoundEvaluationInput): RoundEvaluation {
  if (input.pickCount && input.slots.length === 1) return evaluateSelection(input, input.pickCount);
  const result = evaluateRoundOne(input);
  return { ...result, winnerKeys: result.winnerKey ? result.winnerKey.split("|") : [] };
}
