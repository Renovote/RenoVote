import { describe, expect, test } from "vitest";
import { budgetTotals } from "@contracts/budget";
const ideas = [{ estimatedCost: "100", actualCost: "80" }, { estimatedCost: "50", actualCost: "40" }];
describe("project budget fallback", () => {
  test("rolls up idea estimates and actuals when manual totals are unset", () => {
    expect(budgetTotals({}, ideas)).toMatchObject({ estimated: 150, actual: 120 });
  });
  test("manual totals independently replace the rollup, including zero", () => {
    expect(budgetTotals({ estimatedBudget: "0" }, ideas)).toMatchObject({ estimated: 0, actual: 120 });
    expect(budgetTotals({ actualBudget: "200" }, ideas)).toMatchObject({ estimated: 150, actual: 200 });
  });
  test("clearing both totals restores automatic amounts", () => {
    expect(budgetTotals({ estimatedBudget: null, actualBudget: null }, ideas)).toMatchObject({ estimated: 150, actual: 120 });
  });
});
