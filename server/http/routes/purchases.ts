import { Hono } from "hono";
import { storage } from "../../storage";
import type { PurchaseListItem, PurchaseStatus } from "../../../contracts/purchases";
import { orderByInfo } from "../../services/purchases";
import { toIso } from "../../services/decision-service";
import { buildBudgetSummary } from "../../services/budget-summary";
import { budgetLines, computeBudgetHealth } from "../../services/budget-health";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const purchasesRoutes = new Hono<{ Variables: AuthVariables }>();

const asDate = (value: unknown): Date | null => {
  const iso = toIso(value);
  return iso ? new Date(iso) : null;
};

/**
 * Every product in a project with where it is in the buying process, and the latest
 * day to order it so it arrives before the task that needs it starts. Under
 * /api/projects/:projectId, so the app-wide project middleware requires read access.
 */
purchasesRoutes.get("/api/projects/:projectId/purchases", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [items, ideas, tasks] = await Promise.all([
      storage.getFeaturedItemsByProjectId(projectId),
      storage.getIdeasByProjectId(projectId),
      storage.getTasksByProjectId(projectId),
    ]);
    const ideaById = new Map(ideas.map((idea) => [idea.id, idea]));
    const taskById = new Map(tasks.map((task) => [task.id, task]));
    const now = new Date();

    const list: PurchaseListItem[] = items.map((item) => {
      const idea = ideaById.get(item.ideaId);
      // An idea can be on several tasks; the earliest start is the one that sets the deadline.
      const ideaTasks = (idea?.taskIds ?? []).map((id) => taskById.get(id)).filter((task): task is NonNullable<typeof task> => Boolean(task));
      const soonest = ideaTasks
        .map((task) => ({ task, start: asDate(task.startDate) }))
        .sort((a, b) => (a.start?.getTime() ?? Infinity) - (b.start?.getTime() ?? Infinity))[0];
      const { orderBy, urgency } = orderByInfo({
        status: item.purchaseStatus,
        leadTimeDays: item.leadTimeDays,
        taskStart: soonest?.start ?? null,
        now,
      });
      return {
        id: item.id,
        ideaId: item.ideaId,
        ideaTitle: idea?.title ?? "Removed idea",
        name: item.name,
        imageUrl: item.imageUrl ?? null,
        sourceUrl: item.sourceUrl ?? null,
        retailerName: item.retailerName ?? null,
        currency: item.currency,
        observedPrice: item.observedPrice == null ? null : String(item.observedPrice),
        purchasedPrice: item.purchasedPrice == null ? null : String(item.purchasedPrice),
        purchaseStatus: item.purchaseStatus as PurchaseStatus,
        orderedAt: toIso(item.orderedAt),
        deliveredAt: toIso(item.deliveredAt),
        installedAt: toIso(item.installedAt),
        leadTimeDays: item.leadTimeDays ?? null,
        dimensions: item.dimensions ?? null,
        finish: item.finish ?? null,
        material: item.material ?? null,
        warrantyNote: item.warrantyNote ?? null,
        returnPolicy: item.returnPolicy ?? null,
        batchNote: item.batchNote ?? null,
        spareQuantity: item.spareQuantity ?? null,
        receiptUrl: item.receiptUrl ?? null,
        taskId: soonest?.task.id ?? null,
        taskName: soonest?.task.name ?? null,
        taskStart: soonest?.start?.toISOString() ?? null,
        orderBy: orderBy?.toISOString() ?? null,
        urgency,
      };
    });
    return c.json(list);
  } catch (error) {
    console.error("Error building purchase list:", error);
    return c.json({ message: "Failed to load purchases" }, 500);
  }
});

/**
 * Where the budget is drifting, while there is still room to adjust: variance,
 * the biggest overages, how bought lines compare with their estimates, contingency
 * remaining, and what is committed versus still movable. Read access only.
 */
purchasesRoutes.get("/api/projects/:projectId/budget-health", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [summary, project, products] = await Promise.all([
      buildBudgetSummary(projectId),
      storage.getProject(projectId),
      storage.getFeaturedItemsByProjectId(projectId),
    ]);
    return c.json(
      computeBudgetHealth({
        projectId,
        lines: budgetLines(summary),
        contingencyPercent: project?.contingencyPercent == null ? null : Number(project.contingencyPercent),
        products,
      }),
    );
  } catch (error) {
    console.error("Error building budget health:", error);
    return c.json({ message: "Failed to load budget health" }, 500);
  }
});

export default purchasesRoutes;
