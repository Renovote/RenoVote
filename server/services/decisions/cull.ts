import { CULL_MIN_RANGE, CULL_SIGMA, DECISIVE_LEAD, LOW_MAJORITY, MIN_SURVIVORS_PER_SLOT, lessThan } from "./constants";
import type { EngineCandidate, EngineSlot, TargetScore } from "./types";

export interface CullItem {
  key: string;
  mean: number | null;
  lowShare: number;
}

export interface CullDecline {
  key: string;
  rule: "below_curve" | "low_majority" | "below_threshold";
  mean: number;
  /** The curve cut-off the candidate was measured against. */
  threshold: number;
  lowShare: number;
}

export interface GroupCullResult {
  /** Surviving keys, best first; unscored candidates come last. */
  survivors: string[];
  declined: CullDecline[];
  /** Set when no cull was attempted. */
  skipped: "too_few" | "tight" | null;
}

/**
 * Decides which candidates in one group (normally a slot) to decline after a
 * rating round. Deterministic: the same inputs always give the same result.
 *
 * - Candidates nobody rated are never declined.
 * - Fewer than two rated candidates, or a field whose means span less than
 *   CULL_MIN_RANGE, is left alone.
 * - Otherwise decline whoever is clearly below the group (mean under
 *   mean - CULL_SIGMA * standard deviation) or rated in the bottom band by most voters.
 * - Always keep MIN_SURVIVORS_PER_SLOT, and never cull down to a single survivor
 *   unless it leads the best declined candidate by DECISIVE_LEAD; otherwise keep
 *   that one too (the field was not really separated).
 */
export function cullGroup(items: CullItem[]): GroupCullResult {
  const unscored = items.filter((item) => item.mean === null).map((item) => item.key).sort();
  const scored = items
    .filter((item): item is CullItem & { mean: number } => item.mean !== null)
    .sort((a, b) => b.mean - a.mean || a.key.localeCompare(b.key));

  const keepAll = (skipped: GroupCullResult["skipped"]): GroupCullResult => ({
    survivors: [...scored.map((item) => item.key), ...unscored],
    declined: [],
    skipped,
  });

  if (scored.length < 2) return keepAll("too_few");
  const range = scored[0].mean - scored[scored.length - 1].mean;
  if (lessThan(range, CULL_MIN_RANGE)) return keepAll("tight");

  const mu = scored.reduce((sum, item) => sum + item.mean, 0) / scored.length;
  const sigma = Math.sqrt(scored.reduce((sum, item) => sum + (item.mean - mu) ** 2, 0) / scored.length);
  const threshold = mu - CULL_SIGMA * sigma;

  const declined: CullDecline[] = [];
  const kept: typeof scored = [];
  for (const item of scored) {
    if (lessThan(item.mean, threshold)) {
      declined.push({ key: item.key, rule: "below_curve", mean: item.mean, threshold, lowShare: item.lowShare });
    } else if (item.lowShare > LOW_MAJORITY) {
      declined.push({ key: item.key, rule: "low_majority", mean: item.mean, threshold, lowShare: item.lowShare });
    } else {
      kept.push(item);
    }
  }

  const restore = (key: string) => {
    const index = declined.findIndex((entry) => entry.key === key);
    if (index >= 0) declined.splice(index, 1);
    const item = scored.find((entry) => entry.key === key)!;
    kept.push(item);
    kept.sort((a, b) => b.mean - a.mean || a.key.localeCompare(b.key));
  };

  if (kept.length + unscored.length < MIN_SURVIVORS_PER_SLOT) {
    restore(scored[0].key);
  }
  if (kept.length + unscored.length === 1 && declined.length > 0) {
    const bestDeclined = scored.find((item) => declined.some((entry) => entry.key === item.key))!;
    const leader = kept[0] ?? bestDeclined;
    if (lessThan(leader.mean - bestDeclined.mean, DECISIVE_LEAD) && bestDeclined.key !== leader.key) {
      restore(bestDeclined.key);
    }
  }

  return { survivors: [...kept.map((item) => item.key), ...unscored], declined, skipped: null };
}

export interface CullResult {
  bySlot: Record<string, GroupCullResult>;
  survivorsBySlot: Record<string, string[]>;
  declined: Array<CullDecline & { slotId: string }>;
}

/** Applies cullGroup to every slot, using only candidates still in play. */
export function cullSlots(
  slots: EngineSlot[],
  candidates: EngineCandidate[],
  scores: Map<string, TargetScore>,
): CullResult {
  const bySlot: CullResult["bySlot"] = {};
  const survivorsBySlot: CullResult["survivorsBySlot"] = {};
  const declined: CullResult["declined"] = [];
  for (const slot of slots) {
    const active = candidates.filter((candidate) => candidate.slotId === slot.id && candidate.state === "candidate");
    const result = cullGroup(
      active.map((candidate) => {
        const score = scores.get(candidate.slotIdeaId);
        return { key: candidate.slotIdeaId, mean: score?.mean ?? null, lowShare: score?.lowShare ?? 0 };
      }),
    );
    bySlot[slot.id] = result;
    survivorsBySlot[slot.id] = result.survivors;
    for (const entry of result.declined) declined.push({ ...entry, slotId: slot.id });
  }
  return { bySlot, survivorsBySlot, declined };
}
