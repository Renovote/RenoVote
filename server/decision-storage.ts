import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "./db";
import {
  ballotSubmissions,
  ballots,
  decisionEvents,
  decisionRounds,
  decisionSlotIdeas,
  decisionSlots,
  decisionVoters,
  decisions,
  featuredItems,
  ideaRooms,
  ideaScores,
  ideas,
  promotions,
  voterIdentities,
  type Ballot,
  type BallotSubmission,
  type Decision,
  type DecisionEvent,
  type DecisionRound,
  type DecisionSlot,
  type DecisionSlotIdea,
  type DecisionVoter,
  type Promotion,
  type VoterIdentity,
} from "@database/schema";

/**
 * Persistence for the decision workflow. Business rules live in
 * services/decision-service.ts; this file only reads and writes rows.
 *
 * Lifecycle writes use a compare-and-swap on `version` (see casUpdateDecision)
 * because D1 has no interactive transactions: whoever bumps the version first
 * wins, and the loser is told to reload.
 */

export interface SlotWithCandidates {
  slot: DecisionSlot;
  candidates: Array<{ link: DecisionSlotIdea; idea: typeof ideas.$inferSelect | null }>;
}

export const decisionStorage = {
  async listDecisions(projectId: string): Promise<Decision[]> {
    return db.select().from(decisions).where(eq(decisions.projectId, projectId)).orderBy(desc(decisions.updatedAt));
  },

  async getDecision(id: string): Promise<Decision | undefined> {
    const [row] = await db.select().from(decisions).where(eq(decisions.id, id));
    return row;
  },

  async createDecision(
    row: typeof decisions.$inferInsert,
    slots: Array<{ name: string; weight?: number }>,
  ): Promise<Decision> {
    const [created] = await db.insert(decisions).values(row).returning();
    for (const [index, slot] of slots.entries()) {
      await db.insert(decisionSlots).values({ decisionId: created.id, name: slot.name, sortOrder: index, weight: slot.weight ?? 1 });
    }
    return created;
  },

  async updateDecision(id: string, patch: Partial<typeof decisions.$inferInsert>): Promise<Decision | undefined> {
    const [row] = await db.update(decisions).set({ ...patch, updatedAt: new Date() }).where(eq(decisions.id, id)).returning();
    return row;
  },

  /**
   * Applies `patch` only if the decision is still at `expectedVersion`, bumping
   * the version. Returns undefined when someone else got there first.
   */
  async casUpdateDecision(
    id: string,
    expectedVersion: number,
    patch: Partial<typeof decisions.$inferInsert>,
  ): Promise<Decision | undefined> {
    const [row] = await db
      .update(decisions)
      .set({ ...patch, version: sql`${decisions.version} + 1`, updatedAt: new Date() })
      .where(and(eq(decisions.id, id), eq(decisions.version, expectedVersion)))
      .returning();
    return row;
  },

  async deleteDecision(id: string): Promise<void> {
    await db.delete(decisions).where(eq(decisions.id, id));
  },

  async getSlots(decisionId: string): Promise<DecisionSlot[]> {
    return db.select().from(decisionSlots).where(eq(decisionSlots.decisionId, decisionId)).orderBy(asc(decisionSlots.sortOrder), asc(decisionSlots.name));
  },

  async getSlot(id: string): Promise<DecisionSlot | undefined> {
    const [row] = await db.select().from(decisionSlots).where(eq(decisionSlots.id, id));
    return row;
  },

  async createSlot(decisionId: string, slot: { name: string; weight?: number; sortOrder?: number }): Promise<DecisionSlot> {
    const existing = await this.getSlots(decisionId);
    const [row] = await db
      .insert(decisionSlots)
      .values({
        decisionId,
        name: slot.name,
        weight: slot.weight ?? 1,
        sortOrder: slot.sortOrder ?? existing.length,
      })
      .returning();
    return row;
  },

  async updateSlot(id: string, patch: Partial<{ name: string; weight: number; sortOrder: number }>): Promise<DecisionSlot | undefined> {
    const [row] = await db.update(decisionSlots).set(patch).where(eq(decisionSlots.id, id)).returning();
    return row;
  },

  async deleteSlot(id: string): Promise<void> {
    await db.delete(decisionSlots).where(eq(decisionSlots.id, id));
  },

  /** Every slot of a decision with its candidates and the idea each one points at. */
  async getSlotsWithCandidates(decisionId: string): Promise<SlotWithCandidates[]> {
    const slots = await this.getSlots(decisionId);
    if (!slots.length) return [];
    const links = await db
      .select({ link: decisionSlotIdeas, idea: ideas })
      .from(decisionSlotIdeas)
      .leftJoin(ideas, eq(ideas.id, decisionSlotIdeas.ideaId))
      .innerJoin(decisionSlots, eq(decisionSlots.id, decisionSlotIdeas.slotId))
      .where(eq(decisionSlots.decisionId, decisionId))
      .orderBy(asc(decisionSlotIdeas.createdAt));
    return slots.map((slot) => ({
      slot,
      candidates: links.filter((entry) => entry.link.slotId === slot.id).map((entry) => ({ link: entry.link, idea: entry.idea })),
    }));
  },

  async getCandidateLinks(decisionId: string): Promise<DecisionSlotIdea[]> {
    const rows = await db
      .select({ link: decisionSlotIdeas })
      .from(decisionSlotIdeas)
      .innerJoin(decisionSlots, eq(decisionSlots.id, decisionSlotIdeas.slotId))
      .where(eq(decisionSlots.decisionId, decisionId));
    return rows.map((row) => row.link);
  },

  async getCandidateLink(id: string): Promise<DecisionSlotIdea | undefined> {
    const [row] = await db.select().from(decisionSlotIdeas).where(eq(decisionSlotIdeas.id, id));
    return row;
  },

  /** Makes a slot's candidates exactly `ideaIds`, touching only what changed. */
  async setSlotCandidates(slotId: string, ideaIds: string[], addedById: string | null): Promise<void> {
    const current = await db.select().from(decisionSlotIdeas).where(eq(decisionSlotIdeas.slotId, slotId));
    const wanted = new Set(ideaIds);
    const have = new Set(current.map((link) => link.ideaId));
    const remove = [...have].filter((id) => !wanted.has(id));
    const add = [...wanted].filter((id) => !have.has(id));
    if (remove.length) {
      await db.delete(decisionSlotIdeas).where(and(eq(decisionSlotIdeas.slotId, slotId), inArray(decisionSlotIdeas.ideaId, remove)));
    }
    if (add.length) {
      await db.insert(decisionSlotIdeas).values(add.map((ideaId) => ({ slotId, ideaId, addedById }))).onConflictDoNothing();
    }
  },

  async updateCandidate(
    id: string,
    patch: Partial<{ state: string; declinedInRound: number | null; declineReason: unknown }>,
  ): Promise<void> {
    await db.update(decisionSlotIdeas).set(patch as never).where(eq(decisionSlotIdeas.id, id));
  },

  /** Open (not yet decided) decisions in a project that already contain any of these ideas. */
  async findOpenDecisionsContaining(
    projectId: string,
    ideaIds: string[],
    excludeDecisionId: string,
  ): Promise<Array<{ ideaId: string; decisionId: string; decisionTitle: string }>> {
    if (!ideaIds.length) return [];
    const rows = await db
      .select({ ideaId: decisionSlotIdeas.ideaId, decisionId: decisions.id, decisionTitle: decisions.title })
      .from(decisionSlotIdeas)
      .innerJoin(decisionSlots, eq(decisionSlots.id, decisionSlotIdeas.slotId))
      .innerJoin(decisions, eq(decisions.id, decisionSlots.decisionId))
      .where(
        and(
          eq(decisions.projectId, projectId),
          ne(decisions.id, excludeDecisionId),
          ne(decisions.status, "decided"),
          inArray(decisionSlotIdeas.ideaId, ideaIds),
        ),
      );
    const seen = new Set<string>();
    return rows.filter((row) => {
      const key = `${row.ideaId}:${row.decisionId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  },

  async getIdeasByIds(projectId: string, ids: string[]): Promise<Array<typeof ideas.$inferSelect>> {
    if (!ids.length) return [];
    return db.select().from(ideas).where(and(eq(ideas.projectId, projectId), inArray(ideas.id, ids)));
  },

  async addEvent(decisionId: string, type: string, actorUserId: string | null, payload?: unknown): Promise<void> {
    await db.insert(decisionEvents).values({ decisionId, type, actorUserId, payload: (payload ?? null) as never });
  },

  async getEvents(decisionId: string): Promise<DecisionEvent[]> {
    return db.select().from(decisionEvents).where(eq(decisionEvents.decisionId, decisionId)).orderBy(asc(decisionEvents.createdAt));
  },

  // --- Voters and the frozen roster ------------------------------------------

  async getIdentityByUserId(userId: string): Promise<VoterIdentity | undefined> {
    const [row] = await db.select().from(voterIdentities).where(eq(voterIdentities.userId, userId));
    return row;
  },

  /** A member's voter identity, created the first time they are rostered or vote. */
  async getOrCreateMemberIdentity(user: { id: string; name?: string | null; email?: string | null }): Promise<VoterIdentity> {
    const existing = await this.getIdentityByUserId(user.id);
    if (existing) return existing;
    const [created] = await db
      .insert(voterIdentities)
      .values({ kind: "member", userId: user.id, displayName: user.name ?? user.email ?? null, email: user.email ?? null })
      .onConflictDoNothing()
      .returning();
    return created ?? (await this.getIdentityByUserId(user.id))!;
  },

  async replaceRoster(decisionId: string, rows: Array<{ voterIdentityId: string; pool: string; required: boolean }>): Promise<void> {
    await db.delete(decisionVoters).where(eq(decisionVoters.decisionId, decisionId));
    if (rows.length) await db.insert(decisionVoters).values(rows.map((row) => ({ decisionId, ...row })));
  },

  async getRoster(decisionId: string): Promise<Array<{ voter: DecisionVoter; identity: VoterIdentity }>> {
    return db
      .select({ voter: decisionVoters, identity: voterIdentities })
      .from(decisionVoters)
      .innerJoin(voterIdentities, eq(voterIdentities.id, decisionVoters.voterIdentityId))
      .where(eq(decisionVoters.decisionId, decisionId));
  },

  async updateRosterReminder(decisionId: string, voterIdentityId: string, at: Date): Promise<void> {
    await db
      .update(decisionVoters)
      .set({ lastReminderAt: at })
      .where(and(eq(decisionVoters.decisionId, decisionId), eq(decisionVoters.voterIdentityId, voterIdentityId)));
  },

  // --- Rounds ---------------------------------------------------------------

  async createRound(row: typeof decisionRounds.$inferInsert): Promise<DecisionRound> {
    const [created] = await db.insert(decisionRounds).values(row).returning();
    return created;
  },

  async deleteRound(id: string): Promise<void> {
    await db.delete(decisionRounds).where(eq(decisionRounds.id, id));
  },

  async getRounds(decisionId: string): Promise<DecisionRound[]> {
    return db.select().from(decisionRounds).where(eq(decisionRounds.decisionId, decisionId)).orderBy(asc(decisionRounds.cycle), asc(decisionRounds.number));
  },

  async getRound(id: string): Promise<DecisionRound | undefined> {
    const [row] = await db.select().from(decisionRounds).where(eq(decisionRounds.id, id));
    return row;
  },

  /** Open rounds whose deadline has passed, for the scheduler. */
  async getOpenRounds(): Promise<DecisionRound[]> {
    return db.select().from(decisionRounds).where(eq(decisionRounds.status, "open"));
  },

  /**
   * Closes a round only if it is still open, so a deadline sweep and a manual
   * close cannot both run the evaluation. Returns undefined for the loser.
   */
  async claimRoundClose(roundId: string, closeReason: string, closedByUserId: string | null): Promise<DecisionRound | undefined> {
    const [row] = await db
      .update(decisionRounds)
      .set({ status: "closed", closedAt: new Date(), closeReason, closedByUserId })
      .where(and(eq(decisionRounds.id, roundId), eq(decisionRounds.status, "open")))
      .returning();
    return row;
  },

  async reopenClaimedRound(roundId: string): Promise<void> {
    await db.update(decisionRounds).set({ status: "open", closedAt: null, closeReason: null, closedByUserId: null }).where(eq(decisionRounds.id, roundId));
  },

  async setRoundResult(roundId: string, result: unknown): Promise<void> {
    await db.update(decisionRounds).set({ result: result as never }).where(eq(decisionRounds.id, roundId));
  },

  async setRoundDeadline(roundId: string, closesAt: Date | null): Promise<void> {
    await db.update(decisionRounds).set({ closesAt }).where(eq(decisionRounds.id, roundId));
  },

  // --- Ballots and submissions ---------------------------------------------

  async getBallots(roundId: string): Promise<Ballot[]> {
    return db.select().from(ballots).where(eq(ballots.roundId, roundId));
  },

  async getVoterBallots(roundId: string, voterIdentityId: string): Promise<Ballot[]> {
    return db.select().from(ballots).where(and(eq(ballots.roundId, roundId), eq(ballots.voterIdentityId, voterIdentityId)));
  },

  /** A voter's ballots across every round of a cycle, with each round's method, for strong-stance caps. */
  async getVoterBallotsInCycle(decisionId: string, cycle: number, voterIdentityId: string) {
    return db
      .select({ ballot: ballots, round: decisionRounds })
      .from(ballots)
      .innerJoin(decisionRounds, eq(decisionRounds.id, ballots.roundId))
      .where(and(eq(decisionRounds.decisionId, decisionId), eq(decisionRounds.cycle, cycle), eq(ballots.voterIdentityId, voterIdentityId)));
  },

  async saveBallot(row: {
    roundId: string;
    voterIdentityId: string;
    slotIdeaId?: string | null;
    combinationKey?: string | null;
    value: number;
    pool: string;
    isLate: boolean;
  }): Promise<void> {
    const existing = await this.getVoterBallots(row.roundId, row.voterIdentityId);
    const match = existing.find((entry) =>
      row.slotIdeaId ? entry.slotIdeaId === row.slotIdeaId : entry.combinationKey === row.combinationKey,
    );
    if (match) {
      await db.update(ballots).set({ value: row.value, isSeeded: false, isLate: row.isLate, updatedAt: new Date() }).where(eq(ballots.id, match.id));
      return;
    }
    await db.insert(ballots).values({
      roundId: row.roundId,
      voterIdentityId: row.voterIdentityId,
      slotIdeaId: row.slotIdeaId ?? null,
      combinationKey: row.combinationKey ?? null,
      value: row.value,
      pool: row.pool,
      isLate: row.isLate,
    });
  },

  async removeBallot(id: string): Promise<void> {
    await db.delete(ballots).where(eq(ballots.id, id));
  },

  async insertSeededBallots(rows: Array<{ roundId: string; voterIdentityId: string; slotIdeaId: string; value: number; pool: string }>): Promise<void> {
    for (let index = 0; index < rows.length; index += 40) {
      await db.insert(ballots).values(rows.slice(index, index + 40).map((row) => ({ ...row, isSeeded: true }))).onConflictDoNothing();
    }
  },

  async deleteSeededBallots(roundId: string): Promise<number> {
    const removed = await db.delete(ballots).where(and(eq(ballots.roundId, roundId), eq(ballots.isSeeded, true))).returning({ id: ballots.id });
    return removed.length;
  },

  async getSubmissions(roundId: string): Promise<BallotSubmission[]> {
    return db.select().from(ballotSubmissions).where(eq(ballotSubmissions.roundId, roundId));
  },

  async saveSubmission(roundId: string, voterIdentityId: string, isLate: boolean): Promise<void> {
    await db.insert(ballotSubmissions).values({ roundId, voterIdentityId, isLate }).onConflictDoNothing();
  },

  /** Ad hoc scores for every idea in a decision, via the decision, so no huge IN list reaches D1. */
  async getIdeaScoresForDecision(decisionId: string): Promise<Array<{ ideaId: string; userId: string; score: number }>> {
    return db
      .select({ ideaId: ideaScores.ideaId, userId: ideaScores.userId, score: ideaScores.score })
      .from(ideaScores)
      .innerJoin(decisionSlotIdeas, eq(decisionSlotIdeas.ideaId, ideaScores.ideaId))
      .innerJoin(decisionSlots, eq(decisionSlots.id, decisionSlotIdeas.slotId))
      .where(eq(decisionSlots.decisionId, decisionId));
  },

  // --- Promotions -----------------------------------------------------------

  async getPromotions(decisionId: string): Promise<Promotion[]> {
    return db.select().from(promotions).where(eq(promotions.decisionId, decisionId));
  },

  async getPromotion(id: string): Promise<Promotion | undefined> {
    const [row] = await db.select().from(promotions).where(eq(promotions.id, id));
    return row;
  },

  async upsertPromotion(
    decisionId: string,
    slotId: string,
    values: { ideaId: string | null; snapshot: unknown },
  ): Promise<Promotion> {
    const [existing] = await db.select().from(promotions).where(and(eq(promotions.decisionId, decisionId), eq(promotions.slotId, slotId)));
    if (existing) {
      const [updated] = await db
        .update(promotions)
        .set({ ideaId: values.ideaId, snapshot: values.snapshot as never, updatedAt: new Date() })
        .where(eq(promotions.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(promotions).values({ decisionId, slotId, ideaId: values.ideaId, snapshot: values.snapshot as never }).returning();
    return created;
  },

  async setPromotionTask(id: string, taskId: string | null): Promise<void> {
    await db.update(promotions).set({ taskId, updatedAt: new Date() }).where(eq(promotions.id, id));
  },

  async getPromotionsForTask(taskId: string): Promise<Promotion[]> {
    return db.select().from(promotions).where(eq(promotions.taskId, taskId));
  },

  /**
   * Records an outcome that was reached before decisions existed (or by seeding): a
   * decided decision with one slot whose single candidate won, promoted to a task.
   * Used to carry old idea-to-task links forward without losing them.
   */
  async createDecidedDecision(input: {
    projectId: string;
    title: string;
    ideaId: string;
    taskId: string | null;
    createdById: string | null;
    decidedAt?: Date;
    snapshot: unknown;
    outcomeMode?: string;
  }): Promise<Decision> {
    const decidedAt = input.decidedAt ?? new Date();
    const [decision] = await db
      .insert(decisions)
      .values({
        projectId: input.projectId,
        title: input.title,
        status: "decided",
        currentRound: 0,
        settings: {} as never,
        outcomeMode: input.outcomeMode ?? "migrated",
        decidedAt,
        createdById: input.createdById,
      })
      .returning();
    const [slot] = await db.insert(decisionSlots).values({ decisionId: decision.id, name: "Choice", sortOrder: 0 }).returning();
    await db.insert(decisionSlotIdeas).values({ slotId: slot.id, ideaId: input.ideaId, state: "won", addedById: input.createdById });
    await db.insert(promotions).values({
      decisionId: decision.id,
      slotId: slot.id,
      ideaId: input.ideaId,
      taskId: input.taskId,
      snapshot: input.snapshot as never,
    });
    await db.insert(decisionEvents).values({ decisionId: decision.id, type: "migrated", actorUserId: null, payload: { from: "idea_task_link" } as never });
    return decision;
  },

  /** Moves an idea's products from one purchase status to another; anything else is left alone. */
  async moveProductsStatus(ideaId: string, from: string, to: string): Promise<void> {
    await db
      .update(featuredItems)
      .set({ purchaseStatus: to, updatedAt: new Date() })
      .where(and(eq(featuredItems.ideaId, ideaId), eq(featuredItems.purchaseStatus, from)));
  },

  /** What a promotion remembers about its idea, so the record still reads if the idea is deleted. */
  async buildIdeaSnapshot(ideaId: string, slotName: string) {
    const [idea] = await db.select().from(ideas).where(eq(ideas.id, ideaId));
    const products = idea ? await db.select().from(featuredItems).where(eq(featuredItems.ideaId, ideaId)) : [];
    return {
      ideaTitle: idea?.title ?? null,
      slotName,
      estimatedCost: idea?.estimatedCost == null ? null : String(idea.estimatedCost),
      imageUrl: idea?.imageUrls?.[0] ?? null,
      products: products.map((item) => ({ name: item.name, url: item.sourceUrl, price: item.purchasedPrice ?? item.observedPrice ?? null })),
    };
  },

  // --- Room uses ------------------------------------------------------------

  /** Room-use decisions for a project, newest first. */
  async listRoomUseDecisions(projectId: string): Promise<Decision[]> {
    return db.select().from(decisions).where(and(eq(decisions.projectId, projectId), eq(decisions.kind, "room_use"))).orderBy(desc(decisions.createdAt));
  },

  /** A proposal for what a room is for: a private idea of kind "room_use", linked to the room. */
  async createRoomUseIdea(input: { projectId: string; title: string; createdById: string; roomId: string | null }) {
    const [idea] = await db
      .insert(ideas)
      .values({ projectId: input.projectId, title: input.title, createdById: input.createdById, kind: "room_use", isPublic: false })
      .returning();
    if (input.roomId) await db.insert(ideaRooms).values({ ideaId: idea.id, roomId: input.roomId }).onConflictDoNothing();
    return idea;
  },

  async addCandidate(slotId: string, ideaId: string, addedById: string | null): Promise<DecisionSlotIdea> {
    const [link] = await db.insert(decisionSlotIdeas).values({ slotId, ideaId, addedById }).returning();
    return link;
  },

  async deleteIdeaRow(ideaId: string): Promise<void> {
    await db.delete(ideas).where(eq(ideas.id, ideaId));
  },
};
