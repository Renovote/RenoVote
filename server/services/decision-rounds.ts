import {
  MAX_ROOM_USES,
  isValidBallotValue,
  reopenSchema,
  saveBallotSchema,
  setWinnerSchema,
  STANCE_CANT_LIVE_WITH,
  STANCE_LOVE,
  type BallotFormDto,
  type DecisionDto,
  type DecisionResultsDto,
  type DecisionSettings,
  type PersonBallotDto,
  type Pool,
  type ProjectRole,
  type PromotionDto,
  type RoundDto,
  type StrongStanceUsage,
} from "../../contracts/decisions";
import { decisionStorage } from "../decision-storage";
import { storage } from "../storage";
import {
  COMBINATION_HARD_LIMIT,
  CombinationLimitError,
  IllegalTransitionError,
  combinationKey,
  countCombinations,
  defaultEligibilityRules,
  enumerateCombinations,
  evaluateRound,
  isEligible,
  rankCombinations,
  resolvePoolWeights,
  scoreTargets,
  transition,
  type DecisionEvent as EngineEvent,
  type EngineBallot,
  type RoundOutcome,
  type Transition,
} from "./decisions";
import { DecisionError, loadDecisionDto, settingsOf, toIso } from "./decision-service";
import type { Ballot, Decision, DecisionRound, DecisionSlotIdea } from "@database/schema";

const ROLE_RANK: Record<ProjectRole, number> = { viewer: 1, collaborator: 2, manager: 3, owner: 4 };

// ---------------------------------------------------------------------------
// Roster
// ---------------------------------------------------------------------------

/** Everyone with a role on the project, directly or through its address, with their best role. */
async function householdRoles(projectId: string): Promise<Map<string, ProjectRole>> {
  const project = await storage.getProject(projectId);
  if (!project) return new Map();
  const roles = new Map<string, ProjectRole>();
  const add = (userId: string | null | undefined, role: string | null | undefined) => {
    if (!userId || !role || !(role in ROLE_RANK)) return;
    const typed = role as ProjectRole;
    const current = roles.get(userId);
    if (!current || ROLE_RANK[typed] > ROLE_RANK[current]) roles.set(userId, typed);
  };
  add(project.ownerId, "owner");
  for (const member of await storage.getProjectMembers(projectId)) add(member.userId, member.role);
  const address = await storage.getAddress(project.addressId);
  add(address?.userId, "owner");
  for (const membership of await storage.getAddressMemberships(project.addressId)) add(membership.userId, membership.role);
  return roles;
}

/** The household voters a decision's settings allow. Frozen when the vote opens. */
async function buildHouseholdRoster(decision: Decision, settings: DecisionSettings) {
  const rules = defaultEligibilityRules(settings);
  const rows: Array<{ voterIdentityId: string; pool: string; required: boolean }> = [];
  // Whoever added the room (or decision) may narrow who takes part; the default is everyone on the project.
  const only = settings.participantUserIds ? new Set(settings.participantUserIds) : null;
  for (const [userId, role] of await householdRoles(decision.projectId)) {
    if (only && !only.has(userId)) continue;
    if (!isEligible(rules, { pool: "household", role })) continue;
    const user = await storage.getUser(userId);
    if (!user) continue;
    const identity = await decisionStorage.getOrCreateMemberIdentity({
      id: user.id,
      name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name || user.email,
      email: user.email,
    });
    rows.push({ voterIdentityId: identity.id, pool: "household", required: true });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const asBool = (value: unknown) => value === true || value === 1 || value === "1";

function engineBallots(rows: Ballot[]): EngineBallot[] {
  return rows.map((row) => ({
    voterId: row.voterIdentityId,
    pool: row.pool as Pool,
    slotIdeaId: row.slotIdeaId,
    combinationKey: row.combinationKey,
    value: row.value,
    isLate: asBool(row.isLate),
    invalidated: row.invalidatedAt != null,
  }));
}

const currentRoundOf = (decision: Decision, rounds: DecisionRound[]) =>
  rounds.find((round) => round.cycle === decision.currentCycle && round.number === decision.currentRound);

const latestRoundOfCycle = (decision: Decision, rounds: DecisionRound[]) =>
  rounds.filter((round) => round.cycle === decision.currentCycle).sort((a, b) => b.number - a.number)[0];

/**
 * Whether an idea can be voted on in a round. In an open round only ideas still
 * in play count. A late ballot goes to a round that already closed, so it may
 * also name an idea that was declined at the end of that very round.
 */
const votable = (link: DecisionSlotIdea, round: DecisionRound, late: boolean) =>
  late ? link.declinedInRound == null || link.declinedInRound >= round.number : link.state === "candidate";

const futureDate = (value: unknown): Date | null => {
  const iso = toIso(value);
  return iso && new Date(iso).getTime() > Date.now() ? new Date(iso) : null;
};

async function startRound(decision: Decision, number: number, method: "rating" | "stance"): Promise<DecisionRound> {
  const settings = settingsOf(decision);
  return decisionStorage.createRound({
    decisionId: decision.id,
    cycle: decision.currentCycle,
    number,
    method,
    target: method === "rating" ? "ideas" : settings.ballotTarget,
    closesAt: futureDate(decision.dueAt),
  });
}

/**
 * Applies a lifecycle event with an optimistic lock on `version`. Retries a few
 * times if another change lands in between (for example a deadline sweep and a
 * manual close racing); the pure state machine decides what is legal.
 */
async function applyTransition(
  decisionId: string,
  event: EngineEvent,
  extra: (t: Transition) => Partial<Decision> = () => ({}),
): Promise<{ decision: Decision; result: Transition }> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const current = await decisionStorage.getDecision(decisionId);
    if (!current) throw new DecisionError(404, "Decision not found");
    let result: Transition;
    try {
      result = transition({ status: current.status as never, currentRound: current.currentRound, cycle: current.currentCycle }, event);
    } catch (error) {
      if (error instanceof IllegalTransitionError) throw new DecisionError(409, error.message, "illegal_transition");
      throw error;
    }
    const updated = await decisionStorage.casUpdateDecision(decisionId, current.version, {
      status: result.state.status,
      currentRound: result.state.currentRound,
      currentCycle: result.state.cycle,
      ...extra(result),
    });
    if (updated) return { decision: updated, result };
  }
  throw new DecisionError(409, "This decision changed while you were working. Reload and try again.", "conflict");
}

const resetCandidateStates = async (decisionId: string) => {
  for (const link of await decisionStorage.getCandidateLinks(decisionId)) {
    if (link.state !== "candidate") {
      await decisionStorage.updateCandidate(link.id, { state: "candidate", declinedInRound: null, declineReason: null });
    }
  }
};

/** Marks the chosen idea in each slot as won, everything else in play as declined, and records the promotions. */
async function finalizeWinners(decisionId: string, winnerLinkIds: string[], round: number) {
  const winners = new Set(winnerLinkIds);
  const decisionRow = await decisionStorage.getDecision(decisionId);
  // What a room is for is a list of uses, not something to buy or build: no products move and no task is promoted.
  const isRoomUse = decisionRow?.kind === "room_use";
  const slots = await decisionStorage.getSlots(decisionId);
  const links = await decisionStorage.getCandidateLinks(decisionId);
  // Products follow the decision: the winner's become "chosen"; a previous winner's go back to
  // "considering" unless they were already ordered, which is a real-world fact a vote cannot undo.
  if (!isRoomUse) {
    for (const link of links) {
      if (winners.has(link.id)) await decisionStorage.moveProductsStatus(link.ideaId, "considering", "chosen");
      else if (link.state === "won") await decisionStorage.moveProductsStatus(link.ideaId, "chosen", "considering");
    }
  }
  for (const link of links) {
    if (winners.has(link.id)) {
      await decisionStorage.updateCandidate(link.id, { state: "won", declinedInRound: null, declineReason: null });
    } else if (link.state !== "declined") {
      await decisionStorage.updateCandidate(link.id, { state: "declined", declinedInRound: round, declineReason: { rule: "not_selected" } });
    }
  }
  for (const link of isRoomUse ? [] : links.filter((entry) => winners.has(entry.id))) {
    const slot = slots.find((entry) => entry.id === link.slotId);
    await decisionStorage.upsertPromotion(decisionId, link.slotId, {
      ideaId: link.ideaId,
      snapshot: await decisionStorage.buildIdeaSnapshot(link.ideaId, slot?.name ?? ""),
    });
  }
}

// ---------------------------------------------------------------------------
// Opening a vote
// ---------------------------------------------------------------------------

export async function openDecision(decisionId: string, userId: string): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  if (decision.status !== "collecting") throw new DecisionError(409, "This decision is already being voted on.", "illegal_transition");
  const settings = settingsOf(decision);

  const slots = await decisionStorage.getSlotsWithCandidates(decisionId);
  const inPlay = slots.map((entry) => entry.candidates.filter(({ link }) => link.state === "candidate"));
  if (inPlay.some((candidates) => candidates.length === 0)) {
    throw new DecisionError(409, "Every slot needs at least one idea before the vote can open.", "empty_slot");
  }
  if (countCombinations(inPlay.map((c, i) => ({ slotId: String(i), weight: 1, slotIdeaIds: c.map(({ link }) => link.id) }))) > COMBINATION_HARD_LIMIT) {
    throw new DecisionError(409, "There are too many combinations to vote on. Narrow the candidates first.", "too_many_combinations");
  }

  const roster = await buildHouseholdRoster(decision, settings);
  if (roster.length === 0) throw new DecisionError(409, "Nobody is eligible to vote on this decision.", "no_voters");

  // Round and roster first, then the optimistic lock: if someone else opened it
  // in the meantime we throw the round away rather than leave a half-open vote.
  const round = await startRound({ ...decision, currentRound: 1 }, 1, "rating");
  await decisionStorage.replaceRoster(decisionId, roster);
  try {
    await applyTransition(decisionId, { type: "open" });
  } catch (error) {
    await decisionStorage.deleteRound(round.id);
    throw error;
  }

  if (settings.seedFromScores) {
    const scores = await decisionStorage.getIdeaScoresForDecision(decisionId);
    const identityByUser = new Map((await decisionStorage.getRoster(decisionId)).map((entry) => [entry.identity.userId, entry.identity.id]));
    const seeded = inPlay.flat().flatMap(({ link }) =>
      scores
        .filter((score) => score.ideaId === link.ideaId && identityByUser.has(score.userId))
        .map((score) => ({ roundId: round.id, voterIdentityId: identityByUser.get(score.userId)!, slotIdeaId: link.id, value: score.score, pool: "household" })),
    );
    await decisionStorage.insertSeededBallots(seeded);
  }

  await decisionStorage.addEvent(decisionId, "opened", userId, { round: 1, voters: roster.length });
  // Prompt the voters; never let a mail problem block opening.
  void import("./decision-scheduler").then((scheduler) => scheduler.notifyDecisionOpened(decisionId, userId)).catch((error) => console.error("Decision notice failed:", error));
  return loadDecisionDto(decisionId);
}

// ---------------------------------------------------------------------------
// Ballots
// ---------------------------------------------------------------------------

interface VoterContext {
  decision: Decision;
  settings: DecisionSettings;
  round: DecisionRound;
  late: boolean;
  identityId: string;
}

async function voterContext(decisionId: string, userId: string): Promise<VoterContext> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const identity = await decisionStorage.getIdentityByUserId(userId);
  const onRoster = identity && (await decisionStorage.getRoster(decisionId)).some((entry) => entry.identity.id === identity.id);
  if (!identity || !onRoster) throw new DecisionError(403, "You are not on the voter list for this decision.", "not_a_voter");

  const settings = settingsOf(decision);
  const rounds = await decisionStorage.getRounds(decisionId);
  if (decision.status === "voting") {
    const round = currentRoundOf(decision, rounds);
    if (!round || round.status !== "open") throw new DecisionError(409, "There is no open round to vote in.", "no_open_round");
    return { decision, settings, round, late: false, identityId: identity.id };
  }
  if (["discussing", "needs_call", "decided"].includes(decision.status) && settings.lateBallots === "accept") {
    const round = latestRoundOfCycle(decision, rounds);
    if (round && round.status === "closed") {
      // Someone who voted on time cannot rewrite their ballot after the fact; only voters who missed the round can add late ones.
      const alreadyVoted = (await decisionStorage.getSubmissions(round.id)).some((entry) => entry.voterIdentityId === identity.id && !asBool(entry.isLate));
      if (alreadyVoted) throw new DecisionError(409, "You already voted in that round.", "already_voted");
      return { decision, settings, round, late: true, identityId: identity.id };
    }
  }
  throw new DecisionError(409, "Voting is closed for this decision.", "voting_closed");
}

/** Strong-stance usage for one voter across every shortlist round of the current cycle. */
async function strongStanceUsage(
  decision: Decision,
  identityId: string,
  links: DecisionSlotIdea[],
  incoming: Array<{ roundId: string; key: string; value: number }>,
  settings: DecisionSettings,
) {
  const slotOf = new Map(links.map((link) => [link.id, link.slotId]));
  const history = await decisionStorage.getVoterBallotsInCycle(decision.id, decision.currentCycle, identityId);
  const merged = new Map<string, { value: number; slotId: string | null }>();
  for (const { ballot, round } of history) {
    if (round.method !== "stance" || ballot.invalidatedAt) continue;
    const key = `${round.id}|${ballot.slotIdeaId ?? ballot.combinationKey}`;
    merged.set(key, { value: ballot.value, slotId: ballot.slotIdeaId ? (slotOf.get(ballot.slotIdeaId) ?? null) : null });
  }
  for (const entry of incoming) {
    merged.set(`${entry.roundId}|${entry.key}`, { value: entry.value, slotId: slotOf.get(entry.key) ?? null });
  }
  const perSlot = settings.strongStanceCaps.scope === "slot";
  const tally = (target: number) => {
    const buckets = new Map<string, number>();
    for (const entry of merged.values()) {
      if (entry.value !== target) continue;
      const bucket = perSlot && entry.slotId ? entry.slotId : "all";
      buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
    }
    return Math.max(0, ...buckets.values());
  };
  return { love: tally(STANCE_LOVE), cantLiveWith: tally(STANCE_CANT_LIVE_WITH) };
}

const validCombination = (key: string, links: DecisionSlotIdea[], slotCount: number, round: DecisionRound, late: boolean) => {
  const ids = key.split("|");
  const chosen = ids.map((id) => links.find((link) => link.id === id && votable(link, round, late)));
  if (chosen.some((link) => !link)) return false;
  const slotIds = new Set(chosen.map((link) => link!.slotId));
  return ids.length === slotCount && slotIds.size === slotCount && combinationKey(ids) === key;
};

export async function saveBallot(decisionId: string, userId: string, body: unknown): Promise<BallotFormDto> {
  const ctx = await voterContext(decisionId, userId);
  const parsed = saveBallotSchema.safeParse(body);
  if (!parsed.success) throw new DecisionError(400, "A ballot is a list of values, each with a target and a value.");
  const { round, settings, decision } = ctx;
  const links = await decisionStorage.getCandidateLinks(decisionId);
  const slotCount = (await decisionStorage.getSlots(decisionId)).length;
  const wantCombinations = round.method === "stance" && round.target === "combinations";

  const accepted: Array<{ slotIdeaId?: string; combinationKey?: string; value: number }> = [];
  for (const entry of parsed.data.values) {
    const hasIdea = Boolean(entry.slotIdeaId);
    const hasCombination = Boolean(entry.combinationKey);
    if (hasIdea === hasCombination) throw new DecisionError(400, "Each value needs exactly one target.");
    if (!isValidBallotValue(round.method as never, entry.value)) {
      throw new DecisionError(400, round.method === "rating" ? "Ratings are whole numbers from 1 to 10." : "Pick Love it, Fine, Rather not or Can't live with it.");
    }
    if (wantCombinations !== hasCombination) {
      throw new DecisionError(400, wantCombinations ? "This round votes on whole combinations." : "This round votes on individual ideas.");
    }
    if (hasIdea && !links.some((link) => link.id === entry.slotIdeaId && votable(link, round, ctx.late))) {
      throw new DecisionError(400, "That idea is not up for a vote in this decision.");
    }
    if (hasCombination && !validCombination(entry.combinationKey!, links, slotCount, round, ctx.late)) {
      throw new DecisionError(400, "That is not a valid combination for this decision.");
    }
    accepted.push(entry);
  }

  if (round.method === "stance") {
    const usage = await strongStanceUsage(
      decision,
      ctx.identityId,
      links,
      accepted.map((entry) => ({ roundId: round.id, key: (entry.slotIdeaId ?? entry.combinationKey)!, value: entry.value })),
      settings,
    );
    const { love, cantLiveWith } = settings.strongStanceCaps;
    if (love !== null && usage.love > love) throw new DecisionError(409, `You can give "Love it" to at most ${love}.`, "cap_exceeded");
    if (cantLiveWith !== null && usage.cantLiveWith > cantLiveWith) {
      throw new DecisionError(409, `You can say "Can't live with it" to at most ${cantLiveWith}.`, "cap_exceeded");
    }
  }

  for (const entry of accepted) {
    await decisionStorage.saveBallot({
      roundId: round.id,
      voterIdentityId: ctx.identityId,
      slotIdeaId: entry.slotIdeaId,
      combinationKey: entry.combinationKey,
      value: entry.value,
      pool: "household",
      isLate: ctx.late,
    });
  }
  return getBallotForm(decisionId, userId);
}

export async function submitBallot(decisionId: string, userId: string): Promise<BallotFormDto> {
  const ctx = await voterContext(decisionId, userId);
  await decisionStorage.saveSubmission(ctx.round.id, ctx.identityId, ctx.late);
  if (!ctx.late) {
    const roster = await decisionStorage.getRoster(decisionId);
    const submitted = new Set((await decisionStorage.getSubmissions(ctx.round.id)).filter((s) => !asBool(s.isLate)).map((s) => s.voterIdentityId));
    const everyoneDone = roster.filter((entry) => asBool(entry.voter.required)).every((entry) => submitted.has(entry.identity.id));
    if (everyoneDone) {
      try {
        await closeCurrentRound(decisionId, null, "all_voted");
      } catch (error) {
        // Someone else closed it first (a deadline sweep or a collaborator); that is fine.
        if (!(error instanceof DecisionError && error.status === 409)) throw error;
      }
    }
  }
  return getBallotForm(decisionId, userId);
}

export async function getBallotForm(decisionId: string, userId: string): Promise<BallotFormDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const settings = settingsOf(decision);
  const empty = (reason: string): BallotFormDto => ({
    decisionId,
    round: null,
    late: false,
    canVote: false,
    reason,
    submitted: false,
    slots: [],
    combinations: null,
    caps: null,
  });

  let ctx: VoterContext;
  try {
    ctx = await voterContext(decisionId, userId);
  } catch (error) {
    if (error instanceof DecisionError) return empty(error.message);
    throw error;
  }
  const { round } = ctx;
  const slots = await decisionStorage.getSlotsWithCandidates(decisionId);
  const mine = await decisionStorage.getVoterBallots(round.id, ctx.identityId);
  const mineByTarget = new Map(mine.map((ballot) => [ballot.slotIdeaId ?? ballot.combinationKey!, ballot]));
  const submitted = (await decisionStorage.getSubmissions(round.id)).some((entry) => entry.voterIdentityId === ctx.identityId);
  const stance = round.method === "stance";
  const links = slots.flatMap((entry) => entry.candidates.map(({ link }) => link));

  const shownSlots = slots.map(({ slot, candidates }) => {
    const shown = candidates.filter(({ link }) => votable(link, round, ctx.late));
    return {
      id: slot.id,
      name: slot.name,
      fixed: stance && !ctx.late && shown.length === 1,
      candidates: shown.map(({ link, idea }) => {
        const ballot = mineByTarget.get(link.id);
        return {
          id: link.id,
          idea: idea
            ? { id: idea.id, title: idea.title, description: idea.description ?? null, imageUrls: idea.imageUrls ?? null, estimatedCost: idea.estimatedCost == null ? null : String(idea.estimatedCost), isArchived: Boolean(idea.isArchived) }
            : null,
          myValue: ballot?.value ?? null,
          seeded: asBool(ballot?.isSeeded),
        };
      }),
    };
  });

  let combinations: BallotFormDto["combinations"] = null;
  if (stance && round.target === "combinations") {
    const groups = slots.map(({ slot, candidates }) => ({
      slotId: slot.id,
      weight: slot.weight,
      slotIdeaIds: candidates.filter(({ link }) => link.state === "candidate").map(({ link }) => link.id),
    }));
    try {
      combinations = enumerateCombinations(groups).map((ids) => {
        const key = combinationKey(ids);
        return {
          key,
          myValue: mineByTarget.get(key)?.value ?? null,
          parts: ids.map((id) => {
            const slot = slots.find((entry) => entry.candidates.some(({ link }) => link.id === id))!;
            const candidate = slot.candidates.find(({ link }) => link.id === id)!;
            return { slotId: slot.slot.id, slotName: slot.slot.name, slotIdeaId: id, title: candidate.idea?.title ?? "Removed idea", imageUrls: candidate.idea?.imageUrls ?? null };
          }),
        };
      });
    } catch (error) {
      if (!(error instanceof CombinationLimitError)) throw error;
      combinations = [];
    }
  }

  let caps: BallotFormDto["caps"] = null;
  if (stance) {
    const usage = await strongStanceUsage(decision, ctx.identityId, links, [], settings);
    const make = (limit: number | null, used: number): StrongStanceUsage => ({ limit, used });
    caps = {
      love: make(settings.strongStanceCaps.love, usage.love),
      cantLiveWith: make(settings.strongStanceCaps.cantLiveWith, usage.cantLiveWith),
      scope: settings.strongStanceCaps.scope,
    };
  }

  return {
    decisionId,
    round: { id: round.id, number: round.number, method: round.method as never, target: round.target as never, closesAt: toIso(round.closesAt) },
    late: ctx.late,
    canVote: true,
    reason: null,
    submitted,
    slots: shownSlots,
    combinations,
    caps,
  };
}

// ---------------------------------------------------------------------------
// Closing a round
// ---------------------------------------------------------------------------

export async function closeCurrentRound(decisionId: string, actorUserId: string | null, reason: "all_voted" | "deadline" | "manual"): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  if (decision.status !== "voting") throw new DecisionError(409, "There is no round open to close.", "no_open_round");
  const rounds = await decisionStorage.getRounds(decisionId);
  const round = currentRoundOf(decision, rounds);
  if (!round || round.status !== "open") throw new DecisionError(409, "There is no round open to close.", "no_open_round");

  const claimed = await decisionStorage.claimRoundClose(round.id, reason, actorUserId);
  if (!claimed) throw new DecisionError(409, "This round has already closed.", "already_closed");

  const settings = settingsOf(decision);
  const slots = await decisionStorage.getSlots(decisionId);
  const links = await decisionStorage.getCandidateLinks(decisionId);
  const ballotRows = await decisionStorage.getBallots(round.id);

  let evaluation;
  try {
    evaluation = evaluateRound({
      roundNumber: round.number,
      method: round.method as never,
      target: round.target as never,
      slots: slots.map((slot) => ({ id: slot.id, weight: slot.weight })),
      candidates: links.map((link) => ({ slotIdeaId: link.id, slotId: link.slotId, state: link.state as never })),
      ballots: engineBallots(ballotRows),
      poolWeights: resolvePoolWeights(settings.poolWeights),
      pickCount: decision.kind === "room_use" ? (settings.pickCount ?? MAX_ROOM_USES) : null,
    });
  } catch (error) {
    // Nothing was decided; put the round back so a collaborator can fix the cause and retry.
    await decisionStorage.reopenClaimedRound(round.id);
    throw new DecisionError(409, error instanceof Error ? error.message : "This round could not be evaluated.", "evaluation_failed");
  }

  await decisionStorage.setRoundResult(round.id, {
    outcome: evaluation.outcome,
    winnerKey: evaluation.winnerKey,
    classification: evaluation.classification,
    cull: evaluation.cull ? { declined: evaluation.cull.declined, bySlot: evaluation.cull.bySlot } : null,
    survivorsBySlot: evaluation.survivorsBySlot,
    ranked: evaluation.ranked.slice(0, 25),
    rankedWithLate: evaluation.rankedWithLate.slice(0, 25),
    scores: evaluation.scores,
    combinationCount: evaluation.combinationCount,
    poolWeights: settings.poolWeights,
    ballotCount: ballotRows.filter((ballot) => !ballot.invalidatedAt && !asBool(ballot.isLate)).length,
    evaluatedAt: new Date().toISOString(),
  });

  if (evaluation.cull) {
    for (const declined of evaluation.cull.declined) {
      await decisionStorage.updateCandidate(declined.key, {
        state: "declined",
        declinedInRound: round.number,
        declineReason: { rule: declined.rule, mean: declined.mean, threshold: declined.threshold, lowShare: declined.lowShare },
      });
    }
  }

  const requiredVoters = (await decisionStorage.getRoster(decisionId)).filter((entry) => asBool(entry.voter.required)).length;
  const applied = await applyTransition(decisionId, { type: "round_closed", outcome: evaluation.outcome as RoundOutcome, solo: requiredVoters === 1 }, (t) =>
    t.outcomeMode ? { outcomeMode: t.outcomeMode, decidedAt: new Date(), decidedByUserId: null } : {},
  );

  if (applied.result.state.status === "decided" && evaluation.winnerKeys.length > 0) {
    await finalizeWinners(decisionId, evaluation.winnerKeys, round.number);
  }
  if (applied.result.openRound) {
    await startRound(applied.decision, applied.result.openRound.number, applied.result.openRound.method);
  }

  await decisionStorage.addEvent(decisionId, "round_closed", actorUserId, {
    round: round.number,
    reason,
    outcome: evaluation.outcome,
    classification: evaluation.classification?.kind ?? null,
    declined: evaluation.cull?.declined.map((entry) => entry.key) ?? [],
    next: applied.result.state.status,
  });
  return loadDecisionDto(decisionId);
}

// ---------------------------------------------------------------------------
// Manual actions (collaborators only; the route enforces write access)
// ---------------------------------------------------------------------------

export async function readyForNextRound(decisionId: string, userId: string): Promise<DecisionDto> {
  const applied = await applyTransition(decisionId, { type: "ready" });
  await startRound(applied.decision, applied.result.openRound!.number, applied.result.openRound!.method);
  await decisionStorage.addEvent(decisionId, "ready", userId, { round: applied.result.state.currentRound });
  return loadDecisionDto(decisionId);
}

/** Throws away ballots that were only copied in from ad hoc scores, so everyone starts blank. */
export async function forceRevote(decisionId: string, userId: string): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const round = currentRoundOf(decision, await decisionStorage.getRounds(decisionId));
  if (decision.status !== "voting" || !round || round.status !== "open") {
    throw new DecisionError(409, "There is no open round to restart.", "no_open_round");
  }
  const removed = await decisionStorage.deleteSeededBallots(round.id);
  await decisionStorage.addEvent(decisionId, "revote", userId, { round: round.number, removed });
  return loadDecisionDto(decisionId);
}

export async function restoreCandidate(decisionId: string, userId: string, slotIdeaId: string): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  if (!["voting", "discussing", "needs_call"].includes(decision.status)) {
    throw new DecisionError(409, "Ideas can only be restored while the decision is being voted on.", "illegal_transition");
  }
  const link = (await decisionStorage.getCandidateLinks(decisionId)).find((entry) => entry.id === slotIdeaId);
  if (!link) throw new DecisionError(404, "That idea is not part of this decision.");
  if (link.state !== "declined") throw new DecisionError(409, "That idea is not declined.");
  await decisionStorage.updateCandidate(link.id, { state: "candidate", declinedInRound: null, declineReason: null });
  await decisionStorage.addEvent(decisionId, "restored", userId, { slotIdeaId: link.id, ideaId: link.ideaId });
  return loadDecisionDto(decisionId);
}

export async function drawingBoard(decisionId: string, userId: string): Promise<DecisionDto> {
  await applyTransition(decisionId, { type: "drawing_board" });
  await resetCandidateStates(decisionId);
  await decisionStorage.addEvent(decisionId, "drawing_board", userId);
  return loadDecisionDto(decisionId);
}

export async function reopenDecision(decisionId: string, userId: string, body: unknown): Promise<DecisionDto> {
  const parsed = reopenSchema.safeParse(body);
  if (!parsed.success) throw new DecisionError(400, "Say why you are reopening this decision.");
  await applyTransition(decisionId, { type: "reopen" }, () => ({ outcomeMode: null, decidedAt: null, decidedByUserId: null }));
  await resetCandidateStates(decisionId);
  await decisionStorage.addEvent(decisionId, "reopened", userId, { reason: parsed.data.reason });
  return loadDecisionDto(decisionId);
}

/** Picks the winner by hand: one idea per slot, from any state. Works in every status, including collecting and an already decided decision (an edit). */
export async function setWinner(decisionId: string, userId: string, body: unknown): Promise<DecisionDto> {
  const parsed = setWinnerSchema.safeParse(body);
  if (!parsed.success) throw new DecisionError(400, "Pick one idea for each slot.");
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const links = await decisionStorage.getCandidateLinks(decisionId);
  const slots = await decisionStorage.getSlots(decisionId);
  const chosen = parsed.data.slotIdeaIds.map((id) => links.find((link) => link.id === id));
  if (decision.kind === "room_use") {
    // A room has a handful of uses, not one: pick between one and the limit.
    const limit = settingsOf(decision).pickCount ?? MAX_ROOM_USES;
    if (chosen.some((link) => !link) || new Set(parsed.data.slotIdeaIds).size !== chosen.length || chosen.length < 1 || chosen.length > limit) {
      throw new DecisionError(400, `Pick between 1 and ${limit} uses for this room.`);
    }
  } else if (chosen.some((link) => !link) || new Set(chosen.map((link) => link!.slotId)).size !== slots.length || chosen.length !== slots.length) {
    throw new DecisionError(400, "Pick exactly one idea for each slot.");
  }

  const previousStatus = decision.status;
  const rounds = await decisionStorage.getRounds(decisionId);
  const open = previousStatus === "voting" ? currentRoundOf(decision, rounds) : undefined;
  const applied = await applyTransition(decisionId, { type: "set_winner" }, () => ({
    outcomeMode: "manual",
    decidedAt: new Date(),
    decidedByUserId: userId,
  }));
  if (open && open.status === "open") {
    const closed = await decisionStorage.claimRoundClose(open.id, "manual", userId);
    if (closed) await decisionStorage.setRoundResult(open.id, { outcome: "manual_override", evaluatedAt: new Date().toISOString() });
  }
  await finalizeWinners(decisionId, chosen.map((link) => link!.id), applied.decision.currentRound);
  await decisionStorage.addEvent(decisionId, "winner_set", userId, {
    slotIdeaIds: chosen.map((link) => link!.id),
    reason: parsed.data.reason ?? null,
    previousStatus,
  });
  return loadDecisionDto(decisionId);
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export async function getResults(decisionId: string): Promise<DecisionResultsDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const settings = settingsOf(decision);
  const roster = await decisionStorage.getRoster(decisionId);
  const required = roster.filter((entry) => asBool(entry.voter.required));
  const rounds = await decisionStorage.getRounds(decisionId);

  const roundDtos: RoundDto[] = [];
  for (const round of rounds) {
    const submissions = await decisionStorage.getSubmissions(round.id);
    const onTime = new Set(submissions.filter((entry) => !asBool(entry.isLate)).map((entry) => entry.voterIdentityId));
    const closed = round.status === "closed";
    // Totals and who-said-what stay private while a round is open, unless the requester turned that off.
    const hidden = !closed && settings.privateUntilClose;
    const ballotRows = await decisionStorage.getBallots(round.id);
    let perPerson: PersonBallotDto[] | null = null;
    if (!hidden) {
      const byVoter = new Map<string, PersonBallotDto>();
      const names = new Map(roster.map((entry) => [entry.identity.id, entry.identity.displayName]));
      for (const ballot of ballotRows.filter((entry) => !entry.invalidatedAt)) {
        const key = `${ballot.voterIdentityId}|${asBool(ballot.isLate) ? "late" : "ontime"}`;
        const person = byVoter.get(key) ?? {
          voterIdentityId: ballot.voterIdentityId,
          displayName: names.get(ballot.voterIdentityId) ?? null,
          pool: ballot.pool as Pool,
          isLate: asBool(ballot.isLate),
          values: {},
        };
        person.values[(ballot.slotIdeaId ?? ballot.combinationKey)!] = ballot.value;
        byVoter.set(key, person);
      }
      perPerson = [...byVoter.values()];
    }
    let withLate: RoundDto["withLate"] = null;
    const snapshot = round.result as { survivorsBySlot?: Record<string, string[]> } | null;
    if (closed && snapshot?.survivorsBySlot && ballotRows.some((ballot) => asBool(ballot.isLate) && !ballot.invalidatedAt)) {
      const slotRows = await decisionStorage.getSlots(decisionId);
      const scores = scoreTargets(engineBallots(ballotRows), resolvePoolWeights(settings.poolWeights), round.method as never, { includeLate: true });
      withLate = rankCombinations(
        slotRows.map((slot) => ({ slotId: slot.id, weight: slot.weight, slotIdeaIds: snapshot.survivorsBySlot![slot.id] ?? [] })),
        scores,
        round.target as never,
      )
        .slice(0, 25)
        .map((entry) => ({ key: entry.key, slotIdeaIds: entry.slotIdeaIds, score: entry.score }));
    }
    roundDtos.push({
      id: round.id,
      cycle: round.cycle,
      number: round.number,
      method: round.method as never,
      target: round.target as never,
      status: round.status as never,
      openedAt: toIso(round.openedAt),
      closesAt: toIso(round.closesAt),
      closedAt: toIso(round.closedAt),
      closeReason: (round.closeReason as never) ?? null,
      progress: { finished: required.filter((entry) => onTime.has(entry.identity.id)).length, required: required.length },
      lateBallotCount: submissions.filter((entry) => asBool(entry.isLate)).length,
      withLate,
      result: closed ? ((round.result as Record<string, unknown> | null) ?? null) : null,
      perPerson,
      hidden,
    });
  }

  const promotionRows = await decisionStorage.getPromotions(decisionId);
  const promotions: PromotionDto[] = promotionRows.map((row) => ({
    id: row.id,
    slotId: row.slotId ?? null,
    ideaId: row.ideaId ?? null,
    taskId: row.taskId ?? null,
    snapshot: (row.snapshot as PromotionDto["snapshot"]) ?? {},
    sourceRemoved: { idea: row.ideaId == null, task: false },
  }));
  return { decisionId, status: decision.status as never, rounds: roundDtos, promotions };
}

