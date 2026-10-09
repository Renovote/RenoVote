import {
  MAX_ROOM_USES,
  proposalSchema,
  roomUseSchema,
  type DecisionDto,
  type RoomUseSummary,
} from "../../contracts/decisions";
import { decisionStorage } from "../decision-storage";
import { storage } from "../storage";
import { DecisionError, loadDecisionDto, projectMemberIds, settingsOf } from "./decision-service";

/**
 * Starts "what is this room for?" for a room, or returns the one already under way. It is an
 * ordinary decision with one slot, run through the same rounds as any other, except that up to
 * a handful of uses win rather than one, and the people taking part write the options themselves.
 */
export async function startRoomUseDecision(
  projectId: string,
  roomId: string,
  userId: string,
  body: unknown,
): Promise<{ decision: DecisionDto; created: boolean }> {
  const parsed = roomUseSchema.safeParse(body ?? {});
  if (!parsed.success) throw new DecisionError(400, "That is not a valid room setup.");
  const project = await storage.getProject(projectId);
  if (!project) throw new DecisionError(404, "Project not found");
  const room = await storage.getFloorplanRoom(roomId);
  if (!room || room.addressId !== project.addressId || (room.projectId && room.projectId !== projectId)) {
    throw new DecisionError(404, "Room not found");
  }

  const open = (await decisionStorage.listRoomUseDecisions(projectId)).find((entry) => entry.roomId === roomId && entry.status !== "decided");
  if (open) return { decision: await loadDecisionDto(open.id), created: false };

  let participantUserIds: string[] | null = null;
  if (parsed.data.participantUserIds && parsed.data.participantUserIds.length > 0) {
    const members = await projectMemberIds(projectId);
    const chosen = [...new Set(parsed.data.participantUserIds)];
    if (chosen.some((id) => !members.has(id))) throw new DecisionError(400, "Everyone taking part must be on the project.");
    participantUserIds = chosen;
  }

  const settings = {
    kind: "room_use",
    privateUntilClose: true,
    seedFromScores: false,
    pickCount: parsed.data.pickCount ?? MAX_ROOM_USES,
    participantUserIds,
    // Someone on their own may want more than five on the table; the limit is the starter's to set.
    ...(parsed.data.proposalsPerPerson ? { proposalsPerPerson: parsed.data.proposalsPerPerson } : {}),
  };
  const created = await decisionStorage.createDecision(
    { projectId, title: `What is ${room.name} for?`, kind: "room_use", roomId, settings: settings as never, createdById: userId },
    [{ name: "Uses" }],
  );
  await decisionStorage.addEvent(created.id, "created", userId, { room: room.name });
  return { decision: await loadDecisionDto(created.id), created: true };
}

async function roomUseContext(decisionId: string) {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  if (decision.kind !== "room_use") throw new DecisionError(409, "This is not a room decision.", "not_room_use");
  const slot = (await decisionStorage.getSlots(decisionId))[0];
  if (!slot) throw new DecisionError(409, "This room decision has no list to add to.");
  return { decision, slot, settings: settingsOf(decision) };
}

/** Whether this person is one of the people asked about the room, and how many uses they have put forward. */
export async function proposalStanding(decisionId: string, userId: string) {
  const { decision, slot, settings } = await roomUseContext(decisionId);
  const members = await projectMemberIds(decision.projectId);
  const asked = members.has(userId) && (!settings.participantUserIds || settings.participantUserIds.includes(userId));
  const used = (await decisionStorage.getCandidateLinks(decisionId)).filter((link) => link.slotId === slot.id && link.addedById === userId).length;
  return { asked, used, limit: settings.proposalsPerPerson, open: decision.status === "collecting" };
}

/** Puts a use forward. Only the people asked about the room can, only before voting opens, and only up to their limit. */
export async function proposeUse(decisionId: string, userId: string, body: unknown): Promise<DecisionDto> {
  const parsed = proposalSchema.safeParse(body);
  if (!parsed.success) throw new DecisionError(400, "Describe the use in a few words.");
  const { decision, slot } = await roomUseContext(decisionId);
  if (decision.status !== "collecting") throw new DecisionError(409, "Uses can only be added before voting opens.", "not_collecting");
  const standing = await proposalStanding(decisionId, userId);
  if (!standing.asked) throw new DecisionError(403, "You are not one of the people asked about this room.", "not_a_participant");
  if (standing.used >= standing.limit) {
    throw new DecisionError(409, `You can put forward up to ${standing.limit} uses.`, "proposal_limit");
  }
  const mine = (await decisionStorage.getSlotsWithCandidates(decisionId))
    .flatMap((entry) => entry.candidates)
    .filter(({ link }) => link.addedById === userId);
  if (mine.some(({ idea }) => idea?.title.toLowerCase() === parsed.data.title.toLowerCase())) {
    throw new DecisionError(409, "You already put that forward.", "duplicate");
  }
  const idea = await decisionStorage.createRoomUseIdea({ projectId: decision.projectId, title: parsed.data.title, createdById: userId, roomId: decision.roomId });
  await decisionStorage.addCandidate(slot.id, idea.id, userId);
  return loadDecisionDto(decisionId);
}

/** Takes a proposal back. You can withdraw your own; a collaborator can remove anyone's. */
export async function withdrawProposal(decisionId: string, userId: string, linkId: string, isCollaborator: boolean): Promise<DecisionDto> {
  const { decision } = await roomUseContext(decisionId);
  if (decision.status !== "collecting") throw new DecisionError(409, "Uses can only be changed before voting opens.", "not_collecting");
  const link = (await decisionStorage.getCandidateLinks(decisionId)).find((entry) => entry.id === linkId);
  if (!link) throw new DecisionError(404, "That use is not part of this decision.");
  if (link.addedById !== userId && !isCollaborator) throw new DecisionError(403, "You can only withdraw your own uses.");
  await decisionStorage.deleteIdeaRow(link.ideaId); // the link goes with it
  return loadDecisionDto(decisionId);
}

/**
 * What the floorplan shows for each room: the agreed uses once decided, otherwise where the
 * conversation stands. A decided brief wins over a newer open one only until someone reopens it.
 */
export async function roomUseSummaries(projectId: string): Promise<RoomUseSummary[]> {
  const all = await decisionStorage.listRoomUseDecisions(projectId);
  const byRoom = new Map<string, (typeof all)[number]>();
  for (const decision of all) {
    if (!decision.roomId) continue;
    const current = byRoom.get(decision.roomId);
    // Prefer one still being worked on, so a room being reconsidered shows that.
    if (!current || (current.status === "decided" && decision.status !== "decided")) byRoom.set(decision.roomId, decision);
  }
  const summaries: RoomUseSummary[] = [];
  const members = await projectMemberIds(projectId);
  for (const decision of byRoom.values()) {
    const settings = settingsOf(decision);
    const slots = await decisionStorage.getSlotsWithCandidates(decision.id);
    const uses = decision.status === "decided"
      ? slots.flatMap((entry) => entry.candidates).filter(({ link }) => link.state === "won").map(({ idea }) => idea?.title ?? "").filter(Boolean)
      : [];
    summaries.push({
      roomId: decision.roomId!,
      decisionId: decision.id,
      status: decision.status as never,
      uses,
      participants: settings.participantUserIds ? settings.participantUserIds.length : members.size,
    });
  }
  return summaries;
}

/**
 * While people are still writing their uses, nobody sees anyone else's, so the first to speak does
 * not set the answer for everyone. Opening the vote reveals them all. This is applied to every
 * response the API sends for a room decision, whoever asks.
 */
export function scrubForViewer<T>(value: T, userId: string): T {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((entry) => scrubForViewer(entry, userId)) as unknown as T;
  const record = value as Record<string, unknown>;
  const isDecision = Array.isArray(record.slots) && record.kind === "room_use" && record.status === "collecting";
  const settings = (record.settings ?? {}) as { privateUntilClose?: boolean };
  if (isDecision && settings.privateUntilClose !== false) {
    return {
      ...record,
      slots: (record.slots as Array<{ candidates: Array<{ addedById: string | null }> }>).map((slot) => ({
        ...slot,
        candidates: slot.candidates.filter((candidate) => candidate.addedById === userId),
      })),
    } as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(record)) out[key] = key === "decision" ? scrubForViewer(inner, userId) : inner;
  return out as T;
}
