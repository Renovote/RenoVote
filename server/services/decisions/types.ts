import type { BallotTarget, CandidateState, Pool, PoolWeights, RoundMethod } from "../../../contracts/decisions";

export type { PoolWeights };

/** A ballot as the engine sees it: no database ids beyond what scoring needs. */
export interface EngineBallot {
  voterId: string;
  pool: Pool;
  /** Set for ballots on an individual idea (a decision-slot-idea link). */
  slotIdeaId?: string | null;
  /** Set for ballots on a whole combination (sorted slot-idea ids joined). */
  combinationKey?: string | null;
  value: number;
  isLate?: boolean;
  invalidated?: boolean;
}

export interface EngineSlot {
  id: string;
  weight: number;
}

export interface EngineCandidate {
  slotIdeaId: string;
  slotId: string;
  state: CandidateState;
}

export interface TargetScore {
  key: string;
  /** Weighted mean of countable ballots; null when there are none. */
  mean: number | null;
  /** Number of countable ballots. */
  count: number;
  /** Sum of pool weights behind the mean. */
  weight: number;
  byPool: Partial<Record<Pool, { mean: number; count: number }>>;
  /** Rating rounds: share of ballots in the bottom band. */
  lowShare: number;
  /** Stance rounds: share of Love ballots. */
  loveShare: number;
  /** Stance rounds: share of Can't-live-with ballots. */
  objectionShare: number;
}

export interface RankedCombination {
  key: string;
  slotIdeaIds: string[];
  score: number;
  /** The score keys whose Love / Can't-live-with shares decide clear vs split for this combination. */
  checkKeys: string[];
}

export type ClassificationKind = "clear" | "tie" | "split";

export interface Classification {
  kind: ClassificationKind;
  winnerKey: string | null;
  runnerUpKey: string | null;
  /** Lead of the top combination over the runner-up, as a share of the scale span. */
  margin: number;
  reasons: string[];
}

export type RoundOutcome = "auto_decided" | "advance" | "clear" | "no_clear";

export interface RoundEvaluationInput {
  roundNumber: number;
  method: RoundMethod;
  target: BallotTarget;
  slots: EngineSlot[];
  candidates: EngineCandidate[];
  ballots: EngineBallot[];
  poolWeights: PoolWeights;
  /**
   * When set, this is a "pick the top few" decision (a single slot): instead of one winner, up to
   * this many options win, and fewer if fewer have real support.
   */
  pickCount?: number | null;
}
