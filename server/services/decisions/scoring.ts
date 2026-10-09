import { POOLS, STANCE_CANT_LIVE_WITH, STANCE_LOVE, type Pool, type RoundMethod } from "../../../contracts/decisions";
import { LOW_BAND_MAX } from "./constants";
import type { EngineBallot, PoolWeights, TargetScore } from "./types";

export const DEFAULT_POOL_WEIGHTS: PoolWeights = { household: 1, guest: 1, account: 1, anonymous: 1 };

export function resolvePoolWeights(partial?: Partial<PoolWeights> | null): PoolWeights {
  return { ...DEFAULT_POOL_WEIGHTS, ...(partial ?? {}) };
}

export function ballotTargetKey(ballot: Pick<EngineBallot, "slotIdeaId" | "combinationKey">): string | null {
  return ballot.combinationKey ?? ballot.slotIdeaId ?? null;
}

export interface ScoreOptions {
  /** Include ballots cast after the round closed. Official results never do. */
  includeLate?: boolean;
}

/**
 * Aggregates ballots into a score per target (an idea link or a combination).
 * Invalidated ballots never count; late ballots count only when asked, which is
 * how the record produces its separate "with late ballots" total. If a voter
 * somehow has two ballots for one target, the last one wins.
 */
export function scoreTargets(
  ballots: EngineBallot[],
  poolWeights: PoolWeights,
  method: RoundMethod,
  options: ScoreOptions = {},
): Map<string, TargetScore> {
  const latest = new Map<string, EngineBallot>();
  for (const ballot of ballots) {
    if (ballot.invalidated) continue;
    if (ballot.isLate && !options.includeLate) continue;
    const key = ballotTargetKey(ballot);
    if (!key) continue;
    if ((poolWeights[ballot.pool] ?? 0) <= 0) continue;
    latest.set(`${ballot.voterId}\u0000${key}`, ballot);
  }

  const grouped = new Map<string, EngineBallot[]>();
  for (const ballot of latest.values()) {
    const key = ballotTargetKey(ballot)!;
    const list = grouped.get(key);
    if (list) list.push(ballot);
    else grouped.set(key, [ballot]);
  }

  const scores = new Map<string, TargetScore>();
  for (const [key, list] of grouped) {
    let weight = 0;
    let weighted = 0;
    let low = 0;
    let love = 0;
    let objection = 0;
    const pools = new Map<Pool, { sum: number; count: number }>();
    for (const ballot of list) {
      const w = poolWeights[ballot.pool];
      weight += w;
      weighted += w * ballot.value;
      if (method === "rating" && ballot.value <= LOW_BAND_MAX) low += w;
      if (method === "stance" && ballot.value === STANCE_LOVE) love += w;
      if (method === "stance" && ballot.value === STANCE_CANT_LIVE_WITH) objection += w;
      const pool = pools.get(ballot.pool) ?? { sum: 0, count: 0 };
      pool.sum += ballot.value;
      pool.count += 1;
      pools.set(ballot.pool, pool);
    }
    const byPool: TargetScore["byPool"] = {};
    for (const pool of POOLS) {
      const entry = pools.get(pool);
      if (entry) byPool[pool] = { mean: entry.sum / entry.count, count: entry.count };
    }
    scores.set(key, {
      key,
      mean: weight > 0 ? weighted / weight : null,
      count: list.length,
      weight,
      byPool,
      lowShare: weight > 0 ? low / weight : 0,
      loveShare: weight > 0 ? love / weight : 0,
      objectionShare: weight > 0 ? objection / weight : 0,
    });
  }
  return scores;
}
