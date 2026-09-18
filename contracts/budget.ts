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
