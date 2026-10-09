import type { BallotTarget } from "../../../contracts/decisions";
import { COMBINATION_HARD_LIMIT } from "./constants";
import type { RankedCombination, TargetScore } from "./types";

export class CombinationLimitError extends Error {
  constructor(public readonly count: number, public readonly limit: number) {
    super(`This decision has ${count} combinations, which is over the safety limit of ${limit}. Narrow the candidates.`);
    this.name = "CombinationLimitError";
  }
}

export interface SlotGroup {
  slotId: string;
  weight: number;
  /** The slot-idea links still in play for this slot. */
  slotIdeaIds: string[];
}

/** A combination is one slot-idea per slot. Its key is the sorted ids joined, so it is order independent. */
export function combinationKey(slotIdeaIds: string[]): string {
  return [...slotIdeaIds].sort().join("|");
}

export function countCombinations(groups: SlotGroup[]): number {
  if (groups.length === 0) return 0;
  return groups.reduce((total, group) => total * group.slotIdeaIds.length, 1);
}

export function enumerateCombinations(groups: SlotGroup[], limit = COMBINATION_HARD_LIMIT): string[][] {
  const count = countCombinations(groups);
  if (count > limit) throw new CombinationLimitError(count, limit);
  let combos: string[][] = count === 0 ? [] : [[]];
  for (const group of groups) {
    const next: string[][] = [];
    for (const combo of combos) for (const id of group.slotIdeaIds) next.push([...combo, id]);
    combos = next;
  }
  return combos;
}

/**
 * Scores and ranks combinations, best first (ties broken by key so results are
 * stable). With an `ideas` target a combination's score is the slot-weighted
 * mean of its ideas' scores; ideas nobody rated are skipped and the weights of
 * the rest are renormalized (a slot with a single survivor has no ballots and
 * is skipped identically for every combination, so it cannot bias the ranking).
 * With a `combinations` target the score is the direct mean of ballots on the
 * combination. Combinations with nothing to score are left out.
 */
export function rankCombinations(
  groups: SlotGroup[],
  scores: Map<string, TargetScore>,
  target: BallotTarget,
  limit = COMBINATION_HARD_LIMIT,
): RankedCombination[] {
  const ranked: RankedCombination[] = [];
  for (const slotIdeaIds of enumerateCombinations(groups, limit)) {
    const key = combinationKey(slotIdeaIds);
    if (target === "combinations") {
      const score = scores.get(key);
      if (score?.mean == null) continue;
      ranked.push({ key, slotIdeaIds, score: score.mean, checkKeys: [key] });
      continue;
    }
    let weighted = 0;
    let weight = 0;
    slotIdeaIds.forEach((id, index) => {
      const mean = scores.get(id)?.mean;
      if (mean == null) return;
      weighted += groups[index].weight * mean;
      weight += groups[index].weight;
    });
    if (weight <= 0) continue;
    ranked.push({ key, slotIdeaIds, score: weighted / weight, checkKeys: slotIdeaIds });
  }
  return ranked.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}
