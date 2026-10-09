import { Hono } from "hono";
import type { Context } from "hono";
import { decisionStorage } from "../../decision-storage";
import {
  DecisionError,
  addSlot,
  createDecision,
  deleteDecision,
  listDecisions,
  loadDecisionDto,
  removeSlot,
  setSlotIdeas,
  updateDecision,
  updateSlot,
} from "../../services/decision-service";
import {
  closeCurrentRound,
  drawingBoard,
  forceRevote,
  getBallotForm,
  getResults,
  openDecision,
  readyForNextRound,
  reopenDecision,
  restoreCandidate,
  saveBallot,
  setWinner,
  submitBallot,
} from "../../services/decision-rounds";
import { detachPromotionFromTask, promoteDecision, promotionProject, unlinkPromotion } from "../../services/decision-promotion";
import { canAccessProject } from "../../services/project-access";
import { proposalStanding, proposeUse, roomUseSummaries, scrubForViewer, startRoomUseDecision, withdrawProposal } from "../../services/room-uses";
import type { DecisionDto } from "../../../contracts/decisions";
import { requireAuth, type AuthVariables } from "../middleware/auth";

type Ctx = Context<{ Variables: AuthVariables }>;

const decisionsRoutes = new Hono<{ Variables: AuthVariables }>();

const userIdOf = (c: Ctx) => c.get("user")!.claims.sub;

/** Sends a response, first hiding other people's room uses while they are still being written. */
const out = (c: Ctx, value: unknown, status?: 200 | 201) => c.json(scrubForViewer(value, userIdOf(c)) as never, status);

async function readJsonBody(c: Ctx): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

/** Runs a handler and turns a broken rule into its HTTP answer instead of a 500. */
async function respond(c: Ctx, handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof DecisionError) {
      return c.json({ message: error.message, code: error.code }, error.status);
    }
    console.error("Decision route failed:", error);
    return c.json({ message: "Something went wrong with that decision" }, 500);
  }
}

/** Resolves a decision by id and checks the caller's access to its project. */
async function authorize(c: Ctx, decisionId: string, write: boolean) {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  if (!(await canAccessProject(decision.projectId, userIdOf(c), write))) {
    throw new DecisionError(403, "Decision access denied");
  }
  return decision;
}

// Under /api/projects/:projectId the app-wide project middleware already
// requires read access for GET and write access for anything that changes data.
decisionsRoutes.get("/api/projects/:projectId/decisions", requireAuth, (c) =>
  respond(c, async () => c.json(await listDecisions(c.req.param("projectId")))),
);

decisionsRoutes.post("/api/projects/:projectId/decisions", requireAuth, (c) =>
  respond(c, async () => out(c, await createDecision(c.req.param("projectId"), userIdOf(c), await readJsonBody(c)), 201)),
);

decisionsRoutes.get("/api/decisions/:id", requireAuth, (c) =>
  respond(c, async () => {
    const decision = await authorize(c, c.req.param("id"), false);
    const canManage = await canAccessProject(decision.projectId, userIdOf(c), true);
    const permissions: NonNullable<DecisionDto["permissions"]> = { canManage };
    if (decision.kind === "room_use") {
      const standing = await proposalStanding(decision.id, userIdOf(c));
      // The total is a count only: it tells a collaborator whether voting can open without revealing anyone's uses.
      const total = (await decisionStorage.getCandidateLinks(decision.id)).length;
      Object.assign(permissions, { canPropose: standing.asked && standing.open && standing.used < standing.limit, proposalsUsed: standing.used, proposalsLimit: standing.limit, totalProposals: total });
    }
    return out(c, { ...(await loadDecisionDto(c.req.param("id"))), permissions });
  }),
);

decisionsRoutes.patch("/api/decisions/:id", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    return out(c, await updateDecision(c.req.param("id"), userIdOf(c), await readJsonBody(c)));
  }),
);

decisionsRoutes.delete("/api/decisions/:id", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    await deleteDecision(c.req.param("id"));
    return c.json({ success: true });
  }),
);

decisionsRoutes.get("/api/decisions/:id/events", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), false);
    return c.json(await decisionStorage.getEvents(c.req.param("id")));
  }),
);

decisionsRoutes.post("/api/decisions/:id/slots", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    return out(c, await addSlot(c.req.param("id"), await readJsonBody(c)), 201);
  }),
);

decisionsRoutes.patch("/api/decisions/:id/slots/:slotId", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    return out(c, await updateSlot(c.req.param("id"), c.req.param("slotId"), await readJsonBody(c)));
  }),
);

decisionsRoutes.delete("/api/decisions/:id/slots/:slotId", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    return out(c, await removeSlot(c.req.param("id"), c.req.param("slotId")));
  }),
);

decisionsRoutes.put("/api/decisions/:id/slots/:slotId/ideas", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    return out(c, await setSlotIdeas(c.req.param("id"), c.req.param("slotId"), userIdOf(c), await readJsonBody(c)));
  }),
);

/**
 * Lifecycle calls may carry the `version` the client last saw. If the decision
 * has moved on since (a deadline closed the round, someone else decided) the
 * answer is 409 instead of acting on stale information.
 */
async function lifecycle(c: Ctx, run: (id: string, body: any) => Promise<unknown>) {
  const id = c.req.param("id") ?? "";
  const decision = await authorize(c, id, true);
  const body = (await readJsonBody(c)) as Record<string, unknown>;
  if (typeof body?.version === "number" && body.version !== decision.version) {
    throw new DecisionError(409, "This decision changed while you were looking at it. Reload and try again.", "conflict");
  }
  return out(c, await run(id, body ?? {}));
}

decisionsRoutes.post("/api/decisions/:id/open", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id) => openDecision(id, userIdOf(c)))),
);
decisionsRoutes.post("/api/decisions/:id/rounds/current/close", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id) => closeCurrentRound(id, userIdOf(c), "manual"))),
);
decisionsRoutes.post("/api/decisions/:id/ready", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id) => readyForNextRound(id, userIdOf(c)))),
);
decisionsRoutes.post("/api/decisions/:id/revote", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id) => forceRevote(id, userIdOf(c)))),
);
decisionsRoutes.post("/api/decisions/:id/restore", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id, body) => restoreCandidate(id, userIdOf(c), String(body.slotIdeaId ?? "")))),
);
decisionsRoutes.post("/api/decisions/:id/winner", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id, body) => setWinner(id, userIdOf(c), body))),
);
decisionsRoutes.post("/api/decisions/:id/drawing-board", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id) => drawingBoard(id, userIdOf(c)))),
);
decisionsRoutes.post("/api/decisions/:id/reopen", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id, body) => reopenDecision(id, userIdOf(c), body))),
);
decisionsRoutes.post("/api/decisions/:id/promote", requireAuth, (c) =>
  respond(c, () => lifecycle(c, (id, body) => promoteDecision(id, userIdOf(c), body))),
);
decisionsRoutes.delete("/api/decisions/:id/promotions/:promotionId/task", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), true);
    return c.json(await unlinkPromotion(c.req.param("id"), c.req.param("promotionId"), userIdOf(c)));
  }),
);

// "What is this room for?": start (or continue) the room's decision, read what every room is for,
// and let the people asked put uses forward. Anyone asked can propose, Viewers included, so these
// need project read access and the service checks who was asked.
decisionsRoutes.post("/api/projects/:projectId/rooms/:roomId/use-decision", requireAuth, (c) =>
  respond(c, async () => {
    const { decision, created } = await startRoomUseDecision(c.req.param("projectId"), c.req.param("roomId"), userIdOf(c), await readJsonBody(c));
    return out(c, decision, created ? 201 : 200);
  }),
);
decisionsRoutes.get("/api/projects/:projectId/room-uses", requireAuth, (c) =>
  respond(c, async () => c.json(await roomUseSummaries(c.req.param("projectId")))),
);
decisionsRoutes.post("/api/decisions/:id/proposals", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), false);
    return out(c, await proposeUse(c.req.param("id"), userIdOf(c), await readJsonBody(c)), 201);
  }),
);
decisionsRoutes.delete("/api/decisions/:id/proposals/:linkId", requireAuth, (c) =>
  respond(c, async () => {
    const decision = await authorize(c, c.req.param("id"), false);
    const isCollaborator = await canAccessProject(decision.projectId, userIdOf(c), true);
    return out(c, await withdrawProposal(c.req.param("id"), userIdOf(c), c.req.param("linkId"), isCollaborator));
  }),
);

// Detach by promotion id: what a task screen has, and it still works if the decision was deleted.
decisionsRoutes.delete("/api/promotions/:promotionId/task", requireAuth, (c) =>
  respond(c, async () => {
    const { projectId } = await promotionProject(c.req.param("promotionId"));
    if (!(await canAccessProject(projectId, userIdOf(c), true))) throw new DecisionError(403, "Decision access denied");
    await detachPromotionFromTask(c.req.param("promotionId"), userIdOf(c));
    return c.json({ success: true });
  }),
);

// Ballots and results. Anyone on the voter list can vote, including Viewers, so
// these need project read access only; the service checks the voter list itself.
decisionsRoutes.get("/api/decisions/:id/ballot", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), false);
    return c.json(await getBallotForm(c.req.param("id"), userIdOf(c)));
  }),
);
decisionsRoutes.put("/api/decisions/:id/ballot", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), false);
    return c.json(await saveBallot(c.req.param("id"), userIdOf(c), await readJsonBody(c)));
  }),
);
decisionsRoutes.post("/api/decisions/:id/ballot/submit", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), false);
    return c.json(await submitBallot(c.req.param("id"), userIdOf(c)));
  }),
);
decisionsRoutes.get("/api/decisions/:id/results", requireAuth, (c) =>
  respond(c, async () => {
    await authorize(c, c.req.param("id"), false);
    return c.json(await getResults(c.req.param("id")));
  }),
);

export default decisionsRoutes;
