/** Manual project totals independently override the corresponding idea rollup. */
export function budgetTotals(
  project: { estimatedBudget?: string | number | null; actualBudget?: string | number | null },
  ideas: Array<{ estimatedCost?: string | number | null; actualCost?: string | number | null }>,
) {
  const amount = (value: string | number | null | undefined) => Number(value ?? 0) || 0;
  const calculatedEstimated = ideas.reduce((sum, idea) => sum + amount(idea.estimatedCost), 0);
  const calculatedActual = ideas.reduce((sum, idea) => sum + amount(idea.actualCost), 0);
  return {
    calculatedEstimated, calculatedActual,
    estimated: project.estimatedBudget == null ? calculatedEstimated : amount(project.estimatedBudget),
    actual: project.actualBudget == null ? calculatedActual : amount(project.actualBudget),
  };
}

/** One line of the budget: a cost item, or a phase's task costs against its own estimate. */
export interface BudgetHealthLine {
  id: string;
  label: string;
  phase: string;
  estimated: number;
  actual: number;
}

export interface BudgetOverage {
  id: string;
  label: string;
  phase: string;
  over: number;
  /** How far over, as a percentage of the line's estimate. */
  percent: number | null;
}

export type ContingencyStatus = "ok" | "low" | "exhausted";

export interface BudgetHealth {
  projectId: string;
  generatedAt: string;
  totals: { estimated: number; actual: number; variance: number; variancePercent: number | null };
  /** Held as its own line, never spread across the others. Null when the project has not set one. */
  contingency: null | { percent: number; amount: number; used: number; remaining: number; status: ContingencyStatus };
  /** Lines that already have money against them, versus lines still only estimated. */
  committed: { actual: number; spentLines: number };
  uncommitted: { estimated: number; openLines: number };
  /** The biggest overages by amount: one line a few hundred over matters more than ten a few dollars over. */
  biggestOverages: BudgetOverage[];
  /** Whether bought lines are running over or under their estimates, and where that leaves the rest. */
  drift: null | { percent: number; kind: "over" | "under" | "on_track"; comparedLines: number; projectedTotal: number };
  /** Products chosen but not yet ordered, with their listed prices by currency. */
  toOrder: { count: number; totalsByCurrency: Record<string, number> };
}

export const CONTINGENCY_LOW_SHARE = 0.25;
export const MIN_LINES_FOR_DRIFT = 3;
export const DRIFT_TOLERANCE_PERCENT = 5;
