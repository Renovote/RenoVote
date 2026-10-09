import { z } from "zod";

/**
 * Shared shapes for the decision workflow (see docs/decision-workflow-plan.md).
 * Everything here is safe to import from both the client and the server; the
 * decision-engine rules themselves live in server/services/decisions.
 */

/** Ad hoc idea scores and rating-round ballots use the same 1-10 scale. */
export const RATING_MIN = 1;
export const RATING_MAX = 10;

/** Shortlist ballot stances. There is deliberately no 0: a blank is not a stance. */
export const STANCE_CANT_LIVE_WITH = -2;
export const STANCE_RATHER_NOT = -1;
export const STANCE_FINE = 1;
export const STANCE_LOVE = 2;
export const STANCE_VALUES = [STANCE_CANT_LIVE_WITH, STANCE_RATHER_NOT, STANCE_FINE, STANCE_LOVE] as const;
export type StanceValue = (typeof STANCE_VALUES)[number];

export const POOLS = ["household", "guest", "account", "anonymous"] as const;
export type Pool = (typeof POOLS)[number];

export const PROJECT_ROLES = ["owner", "manager", "collaborator", "viewer"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const DECISION_STATUSES = ["collecting", "voting", "discussing", "needs_call", "decided"] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const ROUND_METHODS = ["rating", "stance"] as const;
export type RoundMethod = (typeof ROUND_METHODS)[number];

export const BALLOT_TARGETS = ["ideas", "combinations"] as const;
export type BallotTarget = (typeof BALLOT_TARGETS)[number];

export const CANDIDATE_STATES = ["candidate", "declined", "won"] as const;
export type CandidateState = (typeof CANDIDATE_STATES)[number];

export const OUTCOME_MODES = ["automatic", "vote", "manual", "migrated"] as const;
export type OutcomeMode = (typeof OUTCOME_MODES)[number];

export const ROUND_CLOSE_REASONS = ["all_voted", "deadline", "manual"] as const;
export type RoundCloseReason = (typeof ROUND_CLOSE_REASONS)[number];

/** A decision runs at most this many rounds before a collaborator must make the final call. */
export const MAX_ROUNDS = 3;

/** A room is for a handful of things. Past this it is for everything, which is no answer. */
export const MAX_ROOM_USES = 5;

/** The most uses one person can put forward for a room; someone deciding alone may want many. */
export const MAX_PROPOSALS_PER_PERSON = 10;

export const DECISION_KINDS = ["choice", "room_use"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export function isValidBallotValue(method: RoundMethod, value: number): boolean {
  if (!Number.isInteger(value)) return false;
  if (method === "rating") return value >= RATING_MIN && value <= RATING_MAX;
  return (STANCE_VALUES as readonly number[]).includes(value);
}

export const isValidAdHocScore = (value: number): boolean => isValidBallotValue("rating", value);

/** null means unlimited. Caps apply per decision or per slot, as the requester chooses. */
export const strongStanceCapsSchema = z.object({
  love: z.number().int().min(0).nullable().default(null),
  cantLiveWith: z.number().int().min(0).nullable().default(null),
  scope: z.enum(["decision", "slot"]).default("decision"),
});
export type StrongStanceCaps = z.infer<typeof strongStanceCapsSchema>;

export const poolWeightsSchema = z.object({
  household: z.number().min(0).default(1),
  guest: z.number().min(0).default(1),
  account: z.number().min(0).default(1),
  anonymous: z.number().min(0).default(1),
});
export type PoolWeights = z.infer<typeof poolWeightsSchema>;

/**
 * Chosen by the person requesting a decision. Every field has a default so a
 * quick decision needs no configuration.
 */
export const decisionSettingsSchema = z.object({
  householdVoters: z.enum(["contributors", "members"]).default("members"),
  // Public pools are off until the requester opens them (F8).
  pools: z
    .object({
      guest: z.boolean().default(false),
      account: z.boolean().default(false),
      anonymous: z.boolean().default(false),
    })
    .default({}),
  poolWeights: poolWeightsSchema.default({}),
  // Round 1 always rates individual ideas; this applies to the shortlist rounds (2-3).
  ballotTarget: z.enum(BALLOT_TARGETS).default("ideas"),
  strongStanceCaps: strongStanceCapsSchema.default({}),
  privateUntilClose: z.boolean().default(true),
  seedFromScores: z.boolean().default(true),
  deadlineMode: z.enum(["auto_close", "flag_only"]).default("auto_close"),
  lateBallots: z.enum(["accept", "refuse"]).default("accept"),
  pollAfterDecision: z.boolean().default(false),
  promotion: z.enum(["single_task", "per_slot"]).default("single_task"),
  // Room uses ("what is this room for?"): up to this many uses win, fewer if fewer have support.
  pickCount: z.number().int().min(1).max(MAX_ROOM_USES).nullable().default(null),
  // Who takes part, chosen by whoever adds the room. Null means everyone on the project.
  participantUserIds: z.array(z.string()).max(50).nullable().default(null),
  // How many uses each person may propose.
  proposalsPerPerson: z.number().int().min(1).max(MAX_PROPOSALS_PER_PERSON).default(5),
});
export type DecisionSettings = z.infer<typeof decisionSettingsSchema>;

export function parseDecisionSettings(input: unknown): DecisionSettings {
  return decisionSettingsSchema.parse(input ?? {});
}

/** What the idea list returns for ad hoc scores. `mine` is the caller's own score. */
export interface IdeaScoreSummary {
  ideaId: string;
  average: number | null;
  count: number;
  mine: number | null;
}

/** What idea list endpoints add to each idea: scores, categories and rooms. */
export interface IdeaAssociations {
  myScore: number | null;
  scoreAverage: number | null;
  scoreCount: number;
  categoryIds: string[];
  roomIds: string[];
  /** Room names, so the room filter can match without a second lookup. */
  rooms: string[];
}

/** The public showcase shows the score summary only, never who scored. */
export interface PublicIdeaScore {
  scoreAverage: number | null;
  scoreCount: number;
}

// ---------------------------------------------------------------------------
// Decision API shapes
// ---------------------------------------------------------------------------

/** The UI warns above this many combinations; it never blocks. */
export const COMBINATION_WARN = 12;
export const MAX_SLOTS_PER_DECISION = 10;
export const MAX_CANDIDATES_PER_SLOT = 25;

export const createDecisionSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(5000).nullish(),
  settings: z.record(z.unknown()).optional(),
  dueAt: z.string().datetime({ offset: true }).nullish(),
  slots: z.array(z.object({ name: z.string().trim().min(1).max(100), weight: z.number().min(0.1).max(10).optional() })).min(1).max(MAX_SLOTS_PER_DECISION).optional(),
});
export type CreateDecisionInput = z.infer<typeof createDecisionSchema>;

export const updateDecisionSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  settings: z.record(z.unknown()).optional(),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
});
export type UpdateDecisionInput = z.infer<typeof updateDecisionSchema>;

export const slotSchema = z.object({
  name: z.string().trim().min(1).max(100),
  weight: z.number().min(0.1).max(10).optional(),
  sortOrder: z.number().int().optional(),
});
export type SlotInput = z.infer<typeof slotSchema>;

export const setSlotIdeasSchema = z.object({
  ideaIds: z.array(z.string()).max(MAX_CANDIDATES_PER_SLOT),
});

export interface DecisionIdeaSummary {
  id: string;
  title: string;
  description: string | null;
  imageUrls: string[] | null;
  estimatedCost: string | null;
  isArchived: boolean;
}

export interface DecisionCandidateDto {
  /** The slot-idea link id. Ballots point at this. */
  id: string;
  ideaId: string;
  /** Who put it in the running. For room uses this is who proposed it. */
  addedById: string | null;
  state: CandidateState;
  declinedInRound: number | null;
  declineReason: unknown;
  idea: DecisionIdeaSummary | null;
}

export interface DecisionSlotDto {
  id: string;
  name: string;
  sortOrder: number;
  weight: number;
  candidates: DecisionCandidateDto[];
}

export interface DecisionListItem {
  id: string;
  kind: DecisionKind;
  roomId: string | null;
  title: string;
  status: DecisionStatus;
  currentRound: number;
  dueAt: string | null;
  outcomeMode: OutcomeMode | null;
  decidedAt: string | null;
  slotCount: number;
  candidateCount: number;
  updatedAt: string | null;
}

export interface DecisionDto {
  id: string;
  kind: DecisionKind;
  roomId: string | null;
  projectId: string;
  title: string;
  description: string | null;
  status: DecisionStatus;
  currentRound: number;
  currentCycle: number;
  settings: DecisionSettings;
  dueAt: string | null;
  outcomeMode: OutcomeMode | null;
  decidedAt: string | null;
  decidedByUserId: string | null;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
  slots: DecisionSlotDto[];
  /** Combinations of the candidates still in play; the UI warns above COMBINATION_WARN. */
  combinationCount: number;
  /** How many people were asked to vote, once voting has started. One means a person deciding for themselves. */
  rosterSize?: number;
  /** Set by the detail endpoint: what the caller may do. The server enforces it either way. */
  permissions?: { canManage: boolean; canPropose?: boolean; proposalsUsed?: number; proposalsLimit?: number; totalProposals?: number };
}

/** Shown when an idea you add is already in another open decision. Informational, never blocking. */
export interface AlsoInNotice {
  ideaId: string;
  decisionId: string;
  decisionTitle: string;
}

// ---------------------------------------------------------------------------
// Rounds, ballots and results
// ---------------------------------------------------------------------------

export const ballotValueSchema = z.object({
  /** An idea link (slot-idea id). Exactly one of slotIdeaId / combinationKey is set. */
  slotIdeaId: z.string().optional(),
  combinationKey: z.string().optional(),
  value: z.number().int(),
});
export const saveBallotSchema = z.object({ values: z.array(ballotValueSchema).max(400) });
export type SaveBallotInput = z.infer<typeof saveBallotSchema>;

export const setWinnerSchema = z.object({
  slotIdeaIds: z.array(z.string()).min(1).max(MAX_SLOTS_PER_DECISION),
  reason: z.string().trim().max(1000).optional(),
});

export const reopenSchema = z.object({ reason: z.string().trim().min(1).max(1000) });

export const promoteSchema = z.object({
  taskId: z.string().optional(),
  create: z.object({ phaseId: z.string(), name: z.string().trim().min(1).max(255).optional() }).optional(),
});

export interface BallotFormCandidate {
  /** Slot-idea link id; the ballot value is stored against this. */
  id: string;
  idea: DecisionIdeaSummary | null;
  myValue: number | null;
  seeded: boolean;
}

export interface BallotFormSlot {
  id: string;
  name: string;
  /** Only one idea left in this slot, so there is nothing to vote on. */
  fixed: boolean;
  candidates: BallotFormCandidate[];
}

export interface BallotFormCombination {
  key: string;
  parts: Array<{ slotId: string; slotName: string; slotIdeaId: string; title: string; imageUrls: string[] | null }>;
  myValue: number | null;
}

export interface StrongStanceUsage {
  limit: number | null;
  used: number;
}

export interface BallotFormDto {
  decisionId: string;
  /** The round being voted in, or null when there is nothing open to vote on. */
  round: { id: string; number: number; method: RoundMethod; target: BallotTarget; closesAt: string | null } | null;
  /** True when the round already closed and a ballot would be stored as late. */
  late: boolean;
  canVote: boolean;
  reason: string | null;
  submitted: boolean;
  slots: BallotFormSlot[];
  combinations: BallotFormCombination[] | null;
  caps: { love: StrongStanceUsage; cantLiveWith: StrongStanceUsage; scope: "decision" | "slot" } | null;
}

export interface PersonBallotDto {
  voterIdentityId: string;
  displayName: string | null;
  pool: Pool;
  isLate: boolean;
  /** Keyed by slot-idea id or combination key. */
  values: Record<string, number>;
}

export interface RoundDto {
  id: string;
  cycle: number;
  number: number;
  method: RoundMethod;
  target: BallotTarget;
  status: "open" | "closed";
  openedAt: string | null;
  closesAt: string | null;
  closedAt: string | null;
  closeReason: RoundCloseReason | null;
  /** How many required voters have finished, always visible. */
  progress: { finished: number; required: number };
  lateBallotCount: number;
  /** The snapshot written when the round closed, or null while it is private/open. */
  result: Record<string, unknown> | null;
  /**
   * The same ranking if late ballots were counted. Late ballots never change the
   * official `result`; this is shown beside it, and null when there are none.
   */
  withLate: Array<{ key: string; slotIdeaIds: string[]; score: number }> | null;
  /** Per-person values, revealed once the round closes (or any time if results are not private). */
  perPerson: PersonBallotDto[] | null;
  /** True when totals and per-person values are hidden from the caller right now. */
  hidden: boolean;
}

export interface DecisionResultsDto {
  decisionId: string;
  status: DecisionStatus;
  rounds: RoundDto[];
  promotions: PromotionDto[];
}

export interface PromotionDto {
  id: string;
  slotId: string | null;
  ideaId: string | null;
  taskId: string | null;
  snapshot: { ideaTitle?: string; slotName?: string; estimatedCost?: string | null; imageUrl?: string | null; products?: unknown[] };
  sourceRemoved: { idea: boolean; task: boolean };
}

/** One idea's (or combination's) score as stored in a closed round's snapshot. */
export interface TargetScoreView {
  key: string;
  mean: number | null;
  count: number;
  weight: number;
  byPool: Partial<Record<Pool, { mean: number; count: number }>>;
  lowShare: number;
  loveShare: number;
  objectionShare: number;
}

/**
 * What an idea's old `status` and `taskId` fields now mean. They are no longer stored
 * on the idea: they are worked out from decisions and promotions, so an idea can be in
 * several tasks and a deleted decision or task never takes an idea with it.
 */
export interface IdeaLinks {
  /** pending, approved (it won a decision), in_progress or completed (its task), or rejected (it lost every decision). */
  status: string;
  /** The first task this idea was promoted to, kept so existing screens and the showcase keep working. */
  taskId: string | null;
  /** Every task this idea was promoted to. */
  taskIds?: string[];
}


export const roomUseSchema = z.object({
  proposalsPerPerson: z.number().int().min(1).max(MAX_PROPOSALS_PER_PERSON).nullish(),
  participantUserIds: z.array(z.string()).max(50).nullish(),
  pickCount: z.number().int().min(1).max(MAX_ROOM_USES).nullish(),
});

export const proposalSchema = z.object({ title: z.string().trim().min(1).max(255) });

/** What the floorplan shows for a room: what it is for, or where the conversation about it stands. */
export interface RoomUseSummary {
  roomId: string;
  decisionId: string;
  status: DecisionStatus;
  /** The agreed uses once decided; empty before then. */
  uses: string[];
  /** How many people were asked. */
  participants: number;
}
