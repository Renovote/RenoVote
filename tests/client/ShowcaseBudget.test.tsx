import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ShowcaseBudget, type BudgetPhase } from "../../client/src/components/ShowcaseBudget";

const phases: BudgetPhase[] = [
  { id: "demo", name: "Demo & Prep", total: 1000, groups: [{ id: "demo-costs", name: "Phase costs", rows: [{ id: "haul", name: "Hauling", amount: 1000 }], products: [] }] },
  { id: "finish", name: "Finish", total: 2500, groups: [{ id: "finish-costs", name: "Phase costs", rows: [{ id: "tile", name: "Tile", amount: 2500 }], products: [] }] },
];

describe("ShowcaseBudget", () => {
  it("highlights the open phase in the budget chart summary", () => {
    render(<ShowcaseBudget phases={phases} showPrices showItems />);

    expect(screen.getByTestId("budget-chart-selection")).toHaveTextContent("Total shared: $3,500");
    fireEvent.click(screen.getByRole("button", { name: /Demo & Prep/ }));
    expect(screen.getByTestId("budget-chart-selection")).toHaveTextContent("Demo & Prep: $1,000");
  });
});
