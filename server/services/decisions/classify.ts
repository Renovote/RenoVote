import { MAX_OBJECTION_SHARE, SPLIT_SHARE, WINNER_MARGIN, atLeast } from "./constants";
import type { Classification, RankedCombination, TargetScore } from "./types";

/**
 * Reads a shortlist result the way the articles do:
 *
 * - split: voters strongly prefer different things. An idea in the top
 *   combination is polarized (a large share of Love and of Can't-live-with), or
 *   too many voters object to it outright. Needs a conversation, not a count.
 * - tie: nothing is wrong with the leader, but it does not lead by enough.
 * - clear: a decisive lead with no serious objection.
 */
export function classify(
  ranked: RankedCombination[],
  span: number,
  scores: Map<string, TargetScore>,
): Classification {
  if (ranked.length === 0) {
    return { kind: "tie", winnerKey: null, runnerUpKey: null, margin: 0, reasons: ["no_ballots"] };
  }
  const top = ranked[0];
  const runnerUp = ranked[1] ?? null;
  const margin = runnerUp ? (top.score - runnerUp.score) / span : 1;

  const reasons: string[] = [];
  for (const key of top.checkKeys) {
    const score = scores.get(key);
    if (!score) continue;
    if (atLeast(score.loveShare, SPLIT_SHARE) && atLeast(score.objectionShare, SPLIT_SHARE)) {
      reasons.push(`polarized:${key}`);
    } else if (score.objectionShare > MAX_OBJECTION_SHARE) {
      reasons.push(`objection:${key}`);
    }
  }
  if (reasons.length > 0) {
    return { kind: "split", winnerKey: null, runnerUpKey: runnerUp?.key ?? null, margin, reasons };
  }
  if (!atLeast(margin, WINNER_MARGIN)) {
    return { kind: "tie", winnerKey: null, runnerUpKey: runnerUp?.key ?? null, margin, reasons: ["margin_too_small"] };
  }
  return { kind: "clear", winnerKey: top.key, runnerUpKey: runnerUp?.key ?? null, margin, reasons: [] };
}
