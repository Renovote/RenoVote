import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, test, expect, beforeEach, vi } from "vitest";

import BudgetPage from "@/pages/BudgetPage";
import type { FeaturedItem, Task } from "@contracts/models";

const apiRequestMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", () => ({
  apiRequest: apiRequestMock,
  queryClient: { invalidateQueries: vi.fn() },
  getQueryFn: () => async () => null,
}));

const useQueryMock = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return { ...actual, useQuery: useQueryMock };
});

vi.mock("@/contexts/ProjectContext", () => ({
  useProject: () => ({
    currentProject: { id: "proj-1", name: "Test Project", estimatedBudget: null, actualBudget: null },
    isLoading: false,
  }),
}));

const summary = {
  projectId: "proj-1",
  generatedAt: "2024-01-01T00:00:00.000Z",
  vendors: [],
  categories: ["Cabinetry", "Demo"],
  phases: [
    {
      id: "phase-1",
      name: "Finishing",
      progress: 0,
      order: 1,
      isCompleted: false,
      totals: { actual: 500, estimated: 500, variance: 0, costItemActual: 500, taskActual: 0, phaseEstimate: 0 },
      categories: ["Cabinetry"],
      ledger: [
        {
          id: "cost-1",
          type: "costItem",
          label: "Cabinetry",
          category: "Cabinetry",
          description: "Custom cabinets",
          amount: 500,
          estimated: 500,
          occurredOn: null,
          vendorId: null,
          vendorName: null,
        },
      ],
      sparkline: [],
    },
    {
      id: "phase-2",
      name: "Demo",
      progress: 100,
      order: 2,
      isCompleted: true,
      totals: { actual: 900, estimated: 500, variance: 400, costItemActual: 900, taskActual: 0, phaseEstimate: 0 },
      categories: ["Demo"],
      ledger: [
        {
          id: "cost-2",
          type: "costItem",
          label: "Demo",
          category: "Demo",
          description: "Dumpster rental",
          amount: 900,
          estimated: 500,
          occurredOn: null,
          vendorId: null,
          vendorName: null,
        },
      ],
      sparkline: [],
    },
  ],
};

const tasks: Task[] = [{ id: "task-1", phaseId: "phase-1" } as Task];
const featuredItems: FeaturedItem[] = [
  { id: "item-1", ideaId: "idea-1", taskId: "task-1", name: "Faucet", observedPrice: "120", purchasedPrice: null, isPublic: false } as FeaturedItem,
];

function mockQueries() {
  useQueryMock.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
    const kind = queryKey[2];
    if (kind === "budget-summary") return { data: summary, isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false };
    if (kind === "tasks") return { data: tasks, isLoading: false };
    if (kind === "featured-items") return { data: featuredItems, isLoading: false };
    return { data: undefined, isLoading: false };
  });
}

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BudgetPage />
    </QueryClientProvider>,
  );

describe("BudgetPage inline editing", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
    apiRequestMock.mockReset().mockResolvedValue(new Response("{}"));
    mockQueries();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  test("edits a ledger entry's amount in place and can delete it", async () => {
    const user = userEvent.setup();
    renderPage();

    const accordion = await screen.findByTestId("costs-accordion");
    await user.click(within(accordion).getByText("Finishing"));

    const amountButton = await screen.findByRole("button", { name: /change amount for cabinetry/i });
    await user.click(amountButton);
    const input = screen.getByLabelText("Amount for Cabinetry");
    await user.clear(input);
    await user.type(input, "650");
    await user.keyboard("{Enter}");

    expect(apiRequestMock).toHaveBeenCalledWith("PATCH", "/api/cost-items/cost-1", { actualCost: 650 });

    await user.click(screen.getByRole("button", { name: /delete cabinetry/i }));
    expect(apiRequestMock).toHaveBeenCalledWith("DELETE", "/api/cost-items/cost-1");
  });

  test("edits an item's price in place and can delete it", async () => {
    const user = userEvent.setup();
    renderPage();

    const accordion = await screen.findByTestId("costs-accordion");
    await user.click(within(accordion).getByText("Finishing"));

    expect(await screen.findByText("Faucet")).toBeInTheDocument();

    const priceButton = await screen.findByRole("button", { name: /^change msrp$/i });
    await user.click(priceButton);
    const input = screen.getByLabelText("MSRP");
    await user.clear(input);
    await user.type(input, "150");
    await user.keyboard("{Enter}");

    expect(apiRequestMock).toHaveBeenCalledWith("PATCH", "/api/featured-items/item-1", { observedPrice: "150" });

    await user.click(screen.getByRole("button", { name: /remove faucet/i }));
    expect(apiRequestMock).toHaveBeenCalledWith("DELETE", "/api/featured-items/item-1");
  });

  test("edits a phase's estimated budget in place, admin-only", async () => {
    const user = userEvent.setup();
    renderPage();

    const accordion = await screen.findByTestId("costs-accordion");
    await user.click(within(accordion).getByText("Finishing"));

    const estimateButtons = await screen.findAllByRole("button", { name: /change phase estimated budget/i });
    await user.click(estimateButtons[0]);
    const input = screen.getByLabelText("Phase estimated budget");
    await user.clear(input);
    await user.type(input, "5000");
    await user.keyboard("{Enter}");

    expect(apiRequestMock).toHaveBeenCalledWith("PATCH", "/api/phases/phase-1", { estimatedCost: "5000" });
  });

  test("shows Remaining for an active phase and Over budget for a finished one", async () => {
    renderPage();

    const accordion = await screen.findByTestId("costs-accordion");
    const finishingRow = within(accordion).getByText("Finishing").closest("button")!.parentElement!;
    expect(within(finishingRow).getByText("Remaining")).toBeInTheDocument();
    expect(within(finishingRow).getByText("$0")).toBeInTheDocument();

    const demoRow = within(accordion).getByText("Demo").closest("button")!.parentElement!;
    expect(within(demoRow).getByText("Over budget")).toBeInTheDocument();
    const overAmount = within(demoRow).getByText("$400");
    expect(overAmount.className).toContain("text-destructive");
  });
});
