import { COMBINATION_WARN, RATING_MAX, RATING_MIN, STANCE_CANT_LIVE_WITH, STANCE_LOVE } from "../../../contracts/decisions";

export { COMBINATION_WARN };

/**
 * Tunable defaults for the decision engine. These are implementation choices,
 * not product decisions (docs/decision-workflow-plan.md). Change them here and
 * the tests that pin their behavior.
 */

/** A rating-round candidate is declined when its mean is this many standard deviations under the slot mean. */
export const CULL_SIGMA = 0.5;
/** Ballots at or under this rating count as "bottom band". */
export const LOW_BAND_MAX = 3;
/** A candidate is also declined when more than this share of its ballots are in the bottom band. */
export const LOW_MAJORITY = 0.5;
/** If a slot's candidate means span less than this (two points on the 1-10 scale), the field is too tight to cull. */
export const CULL_MIN_RANGE = 2.0;
/**
 * A cull never leaves a single survivor unless the leader is ahead of the best
 * declined idea by at least this much. Otherwise that idea stays in, and the
 * shortlist round decides. Without it, a one-point lead between two ideas would
 * end the decision with no further vote.
 */
export const DECISIVE_LEAD = 3.0;
/** A slot always keeps at least this many candidates. */
export const MIN_SURVIVORS_PER_SLOT = 1;

/**
 * "Pick the top few" decisions (what a room is for) need support, not just a lead. In the rating
 * round an option must average at least this to stay in; in the shortlist it must average above
 * zero (more people for it than against it). "Or fewer" is allowed: if only two uses clear the bar,
 * the room has two.
 */
export const SELECTION_MIN_RATING = 5;

/** The top combination must lead the runner-up by this share of the scale span to be a clear winner. */
export const WINNER_MARGIN = 0.1;
/** More than this share of Can't-live-with ballots on an idea in the top combination blocks a clear win. */
export const MAX_OBJECTION_SHARE = 0.2;
/** An idea with at least this share of both Love and Can't-live-with ballots is polarized (a split). */
export const SPLIT_SHARE = 0.25;

/** The engine refuses to enumerate beyond this, to keep a runaway product from exhausting memory. */
export const COMBINATION_HARD_LIMIT = 5000;

export const RATING_SPAN = RATING_MAX - RATING_MIN;
export const STANCE_SPAN = STANCE_LOVE - STANCE_CANT_LIVE_WITH;

const EPSILON = 1e-9;
export const atLeast = (value: number, threshold: number) => value >= threshold - EPSILON;
export const lessThan = (value: number, threshold: number) => value < threshold - EPSILON;
