import { ZodError } from "zod";
import {
  MAX_CANDIDATES_PER_SLOT,
  MAX_SLOTS_PER_DECISION,
  createDecisionSchema,
  parseDecisionSettings,
  slotSchema,
  updateDecisionSchema,
  type AlsoInNotice,
  type DecisionDto,
  type DecisionKind,
  type DecisionListItem,
  type DecisionSettings,
  type DecisionStatus,
  type OutcomeMode,
  type SlotInput,
} from "../../contracts/decisions";
import { decisionStorage, type SlotWithCandidates } from "../decision-storage";
import { storage } from "../storage";
import { countCombinations } from "./decisions";
import type { Decision } from "@database/schema";

/** A rule the caller broke, with the HTTP status the route should answer with. */
export class DecisionError extends Error {
  constructor(public readonly status: 400 | 403 | 404 | 409, message: string, public readonly code?: string) {
    super(message);
    this.name = "DecisionError";
  }
}

export const toIso = (value: unknown): string | null => {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const parseInput = <T>(parse: () => T): T => {
  try {
    return parse();
  } catch (error) {
    if (error instanceof ZodError) {
      throw new DecisionError(400, error.issues[0]?.message ? `${error.issues[0].path.join(".") || "input"}: ${error.issues[0].message}` : "Invalid input");
    }
    throw error;
  }
};

/** Who is on the project, directly or through its address: the people a room's brief can ask. */
export async function projectMemberIds(projectId: string): Promise<Set<string>> {
  const project = await storage.getProject(projectId);
  if (!project) return new Set();
  const ids = new Set<string>([project.ownerId]);
  for (const member of await storage.getProjectMembers(projectId)) ids.add(member.userId);
  const address = await storage.getAddress(project.addressId);
  if (address?.userId) ids.add(address.userId);
  for (const membership of await storage.getAddressMemberships(project.addressId)) ids.add(membership.userId);
  return ids;
}

export function settingsOf(decision: Pick<Decision, "settings">): DecisionSettings {
  return parseDecisionSettings(decision.settings);
}

const requireCollecting = (decision: Decision, what: string) => {
  if (decision.status !== "collecting") {
    throw new DecisionError(409, `${what} can only be changed while the decision is collecting ideas.`, "not_collecting");
  }
};

export function toDecisionDto(decision: Decision, slots: SlotWithCandidates[]): DecisionDto {
  const inPlay = slots.map((entry) => entry.candidates.filter(({ link }) => link.state === "candidate").length);
  return {
    id: decision.id,
    kind: (decision.kind as DecisionKind) ?? "choice",
    roomId: decision.roomId ?? null,
    projectId: decision.projectId,
    title: decision.title,
    description: decision.description ?? null,
    status: decision.status as DecisionStatus,
    currentRound: decision.currentRound,
    currentCycle: decision.currentCycle,
    settings: settingsOf(decision),
    dueAt: toIso(decision.dueAt),
    outcomeMode: (decision.outcomeMode as OutcomeMode | null) ?? null,
    decidedAt: toIso(decision.decidedAt),
    decidedByUserId: decision.decidedByUserId ?? null,
    version: decision.version,
    createdAt: toIso(decision.createdAt),
    updatedAt: toIso(decision.updatedAt),
    combinationCount: countCombinations(inPlay.map((count) => ({ slotId: "", weight: 1, slotIdeaIds: new Array(count).fill("") }))),
    slots: slots.map(({ slot, candidates }) => ({
      id: slot.id,
      name: slot.name,
      sortOrder: slot.sortOrder,
      weight: slot.weight,
      candidates: candidates.map(({ link, idea }) => ({
        id: link.id,
        ideaId: link.ideaId,
        addedById: link.addedById ?? null,
        state: link.state as never,
        declinedInRound: link.declinedInRound ?? null,
        declineReason: link.declineReason ?? null,
        idea: idea
          ? {
              id: idea.id,
              title: idea.title,
              description: idea.description ?? null,
              imageUrls: idea.imageUrls ?? null,
              estimatedCost: idea.estimatedCost == null ? null : String(idea.estimatedCost),
              isArchived: Boolean(idea.isArchived),
            }
          : null,
      })),
    })),
  };
}

export async function loadDecisionDto(decisionId: string): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const dto = toDecisionDto(decision, await decisionStorage.getSlotsWithCandidates(decisionId));
  if (decision.status !== "collecting") {
    dto.rosterSize = (await decisionStorage.getRoster(decisionId)).filter((entry) => entry.voter.required).length;
  }
  return dto;
}

export async function listDecisions(projectId: string): Promise<DecisionListItem[]> {
  const rows = await decisionStorage.listDecisions(projectId);
  return Promise.all(
    rows.map(async (decision) => {
      const slots = await decisionStorage.getSlotsWithCandidates(decision.id);
      return {
        id: decision.id,
        kind: (decision.kind as DecisionKind) ?? "choice",
        roomId: decision.roomId ?? null,
        title: decision.title,
        status: decision.status as DecisionStatus,
        currentRound: decision.currentRound,
        dueAt: toIso(decision.dueAt),
        outcomeMode: (decision.outcomeMode as OutcomeMode | null) ?? null,
        decidedAt: toIso(decision.decidedAt),
        slotCount: slots.length,
        candidateCount: slots.reduce((sum, entry) => sum + entry.candidates.length, 0),
        updatedAt: toIso(decision.updatedAt),
      };
    }),
  );
}

export async function createDecision(projectId: string, userId: string, body: unknown): Promise<DecisionDto> {
  const input = parseInput(() => createDecisionSchema.parse(body));
  const settings = parseInput(() => parseDecisionSettings(input.settings));
  const decision = await decisionStorage.createDecision(
    {
      projectId,
      title: input.title,
      description: input.description ?? null,
      settings: settings as never,
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      createdById: userId,
    },
    input.slots?.length ? input.slots : [{ name: "Choice" }],
  );
  await decisionStorage.addEvent(decision.id, "created", userId);
  return loadDecisionDto(decision.id);
}

export async function updateDecision(decisionId: string, userId: string, body: unknown): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  const input = parseInput(() => updateDecisionSchema.parse(body));
  const patch: Partial<Decision> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.dueAt !== undefined) patch.dueAt = input.dueAt ? new Date(input.dueAt) : null;
  if (input.settings !== undefined) {
    requireCollecting(decision, "Settings");
    const merged = parseInput(() => parseDecisionSettings({ ...settingsOf(decision), ...input.settings }));
    // Whoever is asked must be on the project, for a room as for any other decision.
    if (merged.participantUserIds) {
      const members = await projectMemberIds(decision.projectId);
      if (merged.participantUserIds.length === 0 || merged.participantUserIds.some((id) => !members.has(id))) {
        throw new DecisionError(400, "Everyone taking part must be on the project, and at least one person is needed.");
      }
    }
    patch.settings = merged as never;
  }
  if (Object.keys(patch).length) {
    await decisionStorage.updateDecision(decisionId, patch);
    // Moving the deadline of a vote that is under way moves the open round's deadline too.
    if (input.dueAt !== undefined && decision.status === "voting") {
      const open = (await decisionStorage.getRounds(decisionId)).find((round) => round.cycle === decision.currentCycle && round.number === decision.currentRound && round.status === "open");
      if (open) await decisionStorage.setRoundDeadline(open.id, input.dueAt ? new Date(input.dueAt) : null);
    }
    await decisionStorage.addEvent(decisionId, "updated", userId, { fields: Object.keys(patch) });
  }
  return loadDecisionDto(decisionId);
}

export async function deleteDecision(decisionId: string): Promise<void> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  await decisionStorage.deleteDecision(decisionId);
}

export async function addSlot(decisionId: string, body: unknown): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  requireCollecting(decision, "Slots");
  const input: SlotInput = parseInput(() => slotSchema.parse(body));
  if ((await decisionStorage.getSlots(decisionId)).length >= MAX_SLOTS_PER_DECISION) {
    throw new DecisionError(409, `A decision can have up to ${MAX_SLOTS_PER_DECISION} slots.`);
  }
  await decisionStorage.createSlot(decisionId, input);
  return loadDecisionDto(decisionId);
}

async function loadSlot(decisionId: string, slotId: string) {
  const slot = await decisionStorage.getSlot(slotId);
  if (!slot || slot.decisionId !== decisionId) throw new DecisionError(404, "Slot not found");
  return slot;
}

export async function updateSlot(decisionId: string, slotId: string, body: unknown): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  await loadSlot(decisionId, slotId);
  requireCollecting(decision, "Slots");
  const input = parseInput(() => slotSchema.partial().parse(body));
  await decisionStorage.updateSlot(slotId, input);
  return loadDecisionDto(decisionId);
}

export async function removeSlot(decisionId: string, slotId: string): Promise<DecisionDto> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  await loadSlot(decisionId, slotId);
  requireCollecting(decision, "Slots");
  if ((await decisionStorage.getSlots(decisionId)).length <= 1) {
    throw new DecisionError(409, "A decision needs at least one slot.");
  }
  await decisionStorage.deleteSlot(slotId);
  return loadDecisionDto(decisionId);
}

/**
 * Replaces the candidates of one slot. Candidates must be live ideas in the same
 * project, and an idea can sit in only one slot of a decision (two slots holding
 * the same idea would make a combination meaningless). Returns notices for ideas
 * already in another open decision; those are informational and never block.
 */
export async function setSlotIdeas(
  decisionId: string,
  slotId: string,
  userId: string,
  body: unknown,
): Promise<{ decision: DecisionDto; alsoIn: AlsoInNotice[] }> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  await loadSlot(decisionId, slotId);
  requireCollecting(decision, "Candidates");
  if (decision.kind === "room_use") {
    throw new DecisionError(409, "Uses of a room are proposed by the people taking part, not picked from the ideas list.", "room_use");
  }
  const ideaIds = parseInput(() => {
    const raw = (body as { ideaIds?: unknown })?.ideaIds;
    if (!Array.isArray(raw) || raw.some((id) => typeof id !== "string")) throw new DecisionError(400, "ideaIds must be a list of ids");
    return [...new Set(raw as string[])];
  });
  if (ideaIds.length > MAX_CANDIDATES_PER_SLOT) {
    throw new DecisionError(400, `A slot can have up to ${MAX_CANDIDATES_PER_SLOT} candidates.`);
  }

  const found = await decisionStorage.getIdeasByIds(decision.projectId, ideaIds);
  if (found.length !== ideaIds.length) throw new DecisionError(400, "One or more ideas do not belong to this project.");
  const current = new Set((await decisionStorage.getCandidateLinks(decisionId)).filter((link) => link.slotId === slotId).map((link) => link.ideaId));
  const added = ideaIds.filter((id) => !current.has(id));
  if (found.some((idea) => added.includes(idea.id) && idea.isArchived)) {
    throw new DecisionError(409, "An archived idea cannot be added to a decision.");
  }

  const elsewhere = new Set(
    (await decisionStorage.getCandidateLinks(decisionId)).filter((link) => link.slotId !== slotId).map((link) => link.ideaId),
  );
  if (ideaIds.some((id) => elsewhere.has(id))) {
    throw new DecisionError(409, "An idea can only be in one slot of a decision.");
  }

  await decisionStorage.setSlotCandidates(slotId, ideaIds, userId);
  const alsoIn = await decisionStorage.findOpenDecisionsContaining(decision.projectId, added, decisionId);
  return { decision: await loadDecisionDto(decisionId), alsoIn };
}
