import {
  CONTINGENCY_LOW_SHARE,
  DRIFT_TOLERANCE_PERCENT,
  MIN_LINES_FOR_DRIFT,
  type BudgetHealth,
  type BudgetHealthLine,
} from "../../contracts/budget";
import type { BudgetSummary } from "./budget-summary";

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Flattens the phase breakdown into budget lines: every cost item, plus each phase's task costs against its estimate. */
export function budgetLines(summary: Pick<BudgetSummary, "phases">): BudgetHealthLine[] {
  const lines: BudgetHealthLine[] = [];
  for (const phase of summary.phases) {
    for (const entry of phase.ledger) {
      if (entry.type !== "costItem") continue;
      lines.push({ id: entry.id, label: entry.label, phase: phase.name, estimated: entry.estimated ?? 0, actual: entry.amount });
    }
    const { phaseEstimate, taskActual } = phase.totals;
    if (phaseEstimate > 0 || taskActual > 0) {
      lines.push({ id: `phase-${phase.id}`, label: `${phase.name} (tasks)`, phase: phase.name, estimated: phaseEstimate, actual: taskActual });
    }
  }
  return lines;
}

/**
 * Reads the budget the way the articles recommend: where the money is drifting
 * while there is still room to adjust, not just a total that is only useful once
 * the money is gone. Pure, so every rule is easy to pin in a test.
 */
export function computeBudgetHealth(input: {
  projectId: string;
  lines: BudgetHealthLine[];
  contingencyPercent: number | null;
  products: Array<{ purchaseStatus: string; observedPrice: unknown; currency: string }>;
  now?: Date;
}): BudgetHealth {
  const { lines } = input;
  const estimated = lines.reduce((sum, line) => sum + line.estimated, 0);
  const actual = lines.reduce((sum, line) => sum + line.actual, 0);
  const variance = actual - estimated;

  const spent = lines.filter((line) => line.actual > 0);
  const open = lines.filter((line) => line.actual === 0 && line.estimated > 0);
  const uncommittedEstimate = open.reduce((sum, line) => sum + line.estimated, 0);

  const biggestOverages = lines
    .filter((line) => line.actual > line.estimated)
    .map((line) => ({
      id: line.id,
      label: line.label,
      phase: line.phase,
      over: round2(line.actual - line.estimated),
      percent: line.estimated > 0 ? round2(((line.actual - line.estimated) / line.estimated) * 100) : null,
    }))
    .sort((a, b) => b.over - a.over || a.label.localeCompare(b.label))
    .slice(0, 3);

  // Only lines that have both an estimate and money against them say anything about accuracy.
  const compared = lines.filter((line) => line.actual > 0 && line.estimated > 0);
  let drift: BudgetHealth["drift"] = null;
  if (compared.length >= MIN_LINES_FOR_DRIFT) {
    const comparedEstimate = compared.reduce((sum, line) => sum + line.estimated, 0);
    const comparedActual = compared.reduce((sum, line) => sum + line.actual, 0);
    const ratio = comparedActual / comparedEstimate;
    const percent = round2((ratio - 1) * 100);
    const kind = percent > DRIFT_TOLERANCE_PERCENT ? "over" : percent < -DRIFT_TOLERANCE_PERCENT ? "under" : "on_track";
    // If the lines not yet bought drift the same way, this is where the project lands.
    drift = { percent, kind, comparedLines: compared.length, projectedTotal: round2(actual + uncommittedEstimate * ratio) };
  }

  let contingency: BudgetHealth["contingency"] = null;
  if (input.contingencyPercent != null) {
    const amount = round2((input.contingencyPercent / 100) * estimated);
    const used = round2(Math.max(0, variance));
    const remaining = round2(amount - used);
    contingency = {
      percent: input.contingencyPercent,
      amount,
      used,
      remaining,
      status: remaining <= 0 ? "exhausted" : amount > 0 && remaining / amount < CONTINGENCY_LOW_SHARE ? "low" : "ok",
    };
  }

  const waiting = input.products.filter((product) => product.purchaseStatus === "chosen");
  const totalsByCurrency: Record<string, number> = {};
  for (const product of waiting) {
    const price = Number(product.observedPrice);
    if (Number.isFinite(price) && price > 0) totalsByCurrency[product.currency] = round2((totalsByCurrency[product.currency] ?? 0) + price);
  }

  return {
    projectId: input.projectId,
    generatedAt: (input.now ?? new Date()).toISOString(),
    totals: { estimated: round2(estimated), actual: round2(actual), variance: round2(variance), variancePercent: estimated > 0 ? round2((variance / estimated) * 100) : null },
    contingency,
    committed: { actual: round2(actual), spentLines: spent.length },
    uncommitted: { estimated: round2(uncommittedEstimate), openLines: open.length },
    biggestOverages,
    drift,
    toOrder: { count: waiting.length, totalsByCurrency },
  };
}
