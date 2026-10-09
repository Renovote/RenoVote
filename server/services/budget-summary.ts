import { storage } from "../storage";

/**
 * The project's budget broken down by phase: estimates, actual costs (cost items and
 * task costs), variance and a ledger. Shared by the budget screen and the budget
 * health summary so the two can never disagree about the numbers.
 */
export async function buildBudgetSummary(projectId: string) {
    const [phasesList, tasksList, vendors] = await Promise.all([
      storage.getPhasesByProjectId(projectId),
      storage.getTasksByProjectId(projectId),
      storage.getVendorsByProjectId(projectId),
    ]);

    const [costItemsByPhaseEntries, taskCostsByTaskEntries] = await Promise.all([
      Promise.all(
        phasesList.map(async (phase) => ({
          phaseId: phase.id,
          items: await storage.getCostItemsByPhaseId(phase.id),
        })),
      ),
      Promise.all(
        tasksList.map(async (task) => ({
          taskId: task.id,
          costs: await storage.getTaskCosts(task.id),
        })),
      ),
    ]);

    const costItemsByPhase = new Map<string, (typeof costItemsByPhaseEntries)[number]["items"]>();
    for (const entry of costItemsByPhaseEntries) {
      costItemsByPhase.set(entry.phaseId, entry.items);
    }

    const taskCostsByTaskId = new Map<string, (typeof taskCostsByTaskEntries)[number]["costs"]>();
    for (const entry of taskCostsByTaskEntries) {
      taskCostsByTaskId.set(entry.taskId, entry.costs);
    }

    const tasksById = new Map(tasksList.map((task) => [task.id, task] as const));
    const vendorsById = new Map(vendors.map((vendor) => [vendor.id, vendor] as const));
    const allCategories = new Set<string>();

    const toAmount = (value: unknown): number => {
      if (value == null) return 0;
      if (typeof value === "number") {
        return Number.isFinite(value) ? value : 0;
      }
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const toIsoString = (value: unknown): string | null => {
      if (!value) return null;
      if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value.toISOString();
      }
      const parsed = new Date(value as string);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    };

    const buildSparkline = (entries: Array<{ amount: number; occurredOn: string | null }>) => {
      const sorted = [...entries].sort((a, b) => {
        const left = a.occurredOn ?? "";
        const right = b.occurredOn ?? "";
        if (left === right) return 0;
        return left < right ? -1 : 1;
      });
      let running = 0;
      return sorted.map((entry) => {
        running += entry.amount;
        return { date: entry.occurredOn, total: running };
      });
    };

    const phaseSummaries = phasesList.map((phase) => {
      const phaseCostItems = costItemsByPhase.get(phase.id) ?? [];
      const phaseTasks = tasksList.filter((task) => task.phaseId === phase.id);
      const phaseTaskCosts = phaseTasks.flatMap((task) => taskCostsByTaskId.get(task.id) ?? []);

      const ledger = [] as Array<{
        id: string;
        type: "costItem" | "taskCost";
        label: string;
        category: string;
        description: string | null;
        amount: number;
        estimated: number | null;
        occurredOn: string | null;
        taskId?: string | null;
        taskName?: string | null;
        vendorId?: string | null;
        vendorName?: string | null;
      }>;

      let costItemEstimatedTotal = 0;
      let costItemActualTotal = 0;

      for (const item of phaseCostItems) {
        const estimated = toAmount(item.estimatedCost);
        const actual = toAmount(item.actualCost);
        costItemEstimatedTotal += estimated;
        costItemActualTotal += actual;
        allCategories.add(item.category);
        ledger.push({
          id: item.id,
          type: "costItem",
          label: item.category,
          category: item.category,
          description: item.description ?? null,
          amount: actual,
          estimated,
          occurredOn: toIsoString(item.updatedAt ?? item.createdAt ?? null),
        });
      }

      let taskActualTotal = 0;

      for (const cost of phaseTaskCosts) {
        const amount = toAmount(cost.amount);
        taskActualTotal += amount;
        const task = tasksById.get(cost.taskId);
        const vendor = cost.vendorId ? vendorsById.get(cost.vendorId) : undefined;
        ledger.push({
          id: cost.id,
          type: "taskCost",
          label: task?.name ?? "Task Cost",
          category: task?.name ?? "Task Cost",
          description: cost.description ?? null,
          amount,
          estimated: null,
          occurredOn: toIsoString(cost.paidDate ?? cost.createdAt ?? null),
          taskId: cost.taskId,
          taskName: task?.name ?? null,
          vendorId: cost.vendorId ?? null,
          vendorName: vendor?.businessName ?? vendor?.contactName ?? null,
        });
      }

      const phaseEstimate = toAmount((phase as any)?.estimatedCost ?? 0);
      const estimatedTotal = phaseEstimate + costItemEstimatedTotal;
      const actualTotal = costItemActualTotal + taskActualTotal;
      const variance = actualTotal - estimatedTotal;

      const sparkline = buildSparkline(ledger.map((entry) => ({ amount: entry.amount, occurredOn: entry.occurredOn })));

      const isCompleted = phaseTasks.length > 0 && phaseTasks.every((task) => task.status === "completed");

      return {
        id: phase.id,
        name: phase.name ?? "Phase",
        progress: typeof (phase as any)?.progress === "number" ? (phase as any)?.progress : null,
        order: typeof (phase as any)?.order === "number" ? (phase as any)?.order : null,
        isCompleted,
        totals: {
          actual: actualTotal,
          estimated: estimatedTotal,
          variance,
          costItemActual: costItemActualTotal,
          taskActual: taskActualTotal,
          phaseEstimate,
        },
        categories: Array.from(new Set(phaseCostItems.map((item) => item.category))),
        ledger,
        sparkline,
      };
    });

    phaseSummaries.sort((a, b) => {
      const left = a.order ?? 0;
      const right = b.order ?? 0;
      if (left === right) return a.name.localeCompare(b.name);
      return left - right;
    });

    return {
      projectId,
      generatedAt: new Date().toISOString(),
      vendors: vendors.map((vendor) => ({
        id: vendor.id,
        name: vendor.businessName ?? vendor.contactName ?? vendor.email ?? "Vendor",
      })),
      categories: Array.from(allCategories),
      phases: phaseSummaries,
    };
}

export type BudgetSummary = Awaited<ReturnType<typeof buildBudgetSummary>>;
