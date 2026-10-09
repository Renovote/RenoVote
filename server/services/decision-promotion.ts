import { promoteSchema } from "../../contracts/decisions";
import { decisionStorage } from "../decision-storage";
import { EntitlementLimitError, checkItemsPerProjectLimit, entitlementMessages, withEntitlementLock } from "../entitlements";
import { storage } from "../storage";
import { DecisionError } from "./decision-service";
import { getResults } from "./decision-rounds";

/**
 * Attaches a decided decision's winners to work. A task never requires a
 * decision and a decision never owns a task: a promotion is an optional link, so
 * deleting either side only detaches it.
 */
export async function promoteDecision(decisionId: string, userId: string, body: unknown) {
  const parsed = promoteSchema.safeParse(body);
  if (!parsed.success || (!parsed.data.taskId && !parsed.data.create)) {
    throw new DecisionError(400, "Choose an existing task or say where to create one.");
  }
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) throw new DecisionError(404, "Decision not found");
  if (decision.status !== "decided") throw new DecisionError(409, "Only a decided decision can be turned into work.", "not_decided");
  const project = await storage.getProject(decision.projectId);
  if (project?.isArchived) throw new DecisionError(409, "This project is archived. Unarchive it first.");

  const promotions = await decisionStorage.getPromotions(decisionId);
  if (promotions.length === 0) throw new DecisionError(409, "This decision has no winners to promote.");

  if (parsed.data.taskId) {
    const task = await storage.getTask(parsed.data.taskId);
    if (!task || task.projectId !== decision.projectId) throw new DecisionError(400, "That task is not in this project.");
    for (const promotion of promotions) await decisionStorage.setPromotionTask(promotion.id, task.id);
    await decisionStorage.addEvent(decisionId, "promoted", userId, { taskIds: [task.id] });
    return getResults(decisionId);
  }

  const { phaseId, name } = parsed.data.create!;
  const phase = await storage.getPhase(phaseId);
  if (!phase || phase.projectId !== decision.projectId) throw new DecisionError(400, "That phase is not in this project.");
  if (phase.isArchived) throw new DecisionError(409, "That phase is archived. Unarchive it first.");

  const perSlot = JSON.parse(JSON.stringify(decision.settings ?? {})).promotion === "per_slot";
  const groups = perSlot ? promotions.map((promotion) => [promotion]) : [promotions];
  const createdIds: string[] = [];
  try {
    for (const group of groups) {
      const slotName = (group[0].snapshot as { slotName?: string })?.slotName;
      const taskName = perSlot ? `${name ?? decision.title}: ${slotName ?? "Choice"}` : (name ?? decision.title);
      const task = await withEntitlementLock(async () => {
        const limit = await checkItemsPerProjectLimit(decision.projectId);
        if (!limit.allowed) throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(limit.limit));
        return storage.createTask({
          projectId: decision.projectId,
          phaseId,
          name: taskName.slice(0, 255),
          description: `Chosen in the decision "${decision.title}".`,
        });
      });
      createdIds.push(task.id);
      for (const promotion of group) await decisionStorage.setPromotionTask(promotion.id, task.id);
    }
  } catch (error) {
    if (error instanceof EntitlementLimitError) throw new DecisionError(403, error.message);
    throw error;
  }
  await decisionStorage.addEvent(decisionId, "promoted", userId, { taskIds: createdIds, created: true });
  return getResults(decisionId);
}

/**
 * Detaches a promotion from its task given only the promotion, which is what a task
 * screen has. It works even when the decision that created it has since been deleted.
 * Returns the project the promotion belongs to so the route can check access first.
 */
export async function promotionProject(promotionId: string): Promise<{ projectId: string; taskId: string | null }> {
  const promotion = await decisionStorage.getPromotion(promotionId);
  if (!promotion) throw new DecisionError(404, "Promotion not found");
  const idea = promotion.ideaId ? await storage.getIdea(promotion.ideaId) : undefined;
  const task = promotion.taskId ? await storage.getTask(promotion.taskId) : undefined;
  const projectId = idea?.projectId ?? task?.projectId;
  if (!projectId) throw new DecisionError(404, "Promotion not found");
  return { projectId, taskId: promotion.taskId ?? null };
}

export async function detachPromotionFromTask(promotionId: string, userId: string): Promise<void> {
  const promotion = await decisionStorage.getPromotion(promotionId);
  if (!promotion) throw new DecisionError(404, "Promotion not found");
  await decisionStorage.setPromotionTask(promotionId, null);
  if (promotion.decisionId) await decisionStorage.addEvent(promotion.decisionId, "unlinked", userId, { promotionId, taskId: promotion.taskId });
}

/** Detaches one promotion from its task. The decision record and the task both stay. */
export async function unlinkPromotion(decisionId: string, promotionId: string, userId: string) {
  const promotion = await decisionStorage.getPromotion(promotionId);
  if (!promotion || promotion.decisionId !== decisionId) throw new DecisionError(404, "Promotion not found");
  await decisionStorage.setPromotionTask(promotionId, null);
  await decisionStorage.addEvent(decisionId, "unlinked", userId, { promotionId, taskId: promotion.taskId });
  return getResults(decisionId);
}
