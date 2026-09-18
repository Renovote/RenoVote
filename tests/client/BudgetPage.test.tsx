import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, test, expect, beforeEach, vi } from "vitest";

import BudgetPage from "@/pages/BudgetPage";
vi.mock("@/components/BudgetEntryEditor", () => ({ BudgetEntryEditor: () => null }));
vi.mock("@/components/BudgetManagement", () => ({ BudgetManagement: () => null }));

type BudgetLedgerEntry = {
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
};

type BudgetPhaseSummary = {
  id: string;
  name: string;
  progress: number | null;
  order: number | null;
  totals: {
    actual: number;
    estimated: number;
    variance: number;
    costItemActual: number;
    taskActual: number;
    phaseEstimate: number;
  };
  categories: string[];
  ledger: BudgetLedgerEntry[];
  sparkline: { date: string | null; total: number }[];
};

type BudgetSummaryResponse = {
  projectId: string;
  generatedAt: string;
  vendors: { id: string; name: string }[];
  categories: string[];
  phases: BudgetPhaseSummary[];
};

const defaultSummary: BudgetSummaryResponse = {
  projectId: "proj-heritage-kitchen",
  generatedAt: "2024-02-01T16:00:00.000Z",
  vendors: [
    { id: "vendor-artisan", name: "Artisan Millwork Co." },
    { id: "vendor-lighting", name: "Beam & Glow Lighting" },
  ],
  categories: ["Architectural Fees", "Electrical", "Cabinetry"],
  phases: [
    {
      id: "phase-planning",
      name: "Planning & Design",
      progress: 55,
      order: 1,
      totals: {
        actual: 10700,
        estimated: 37000,
        variance: -26300,
        costItemActual: 9500,
        taskActual: 1200,
        phaseEstimate: 25000,
      },
      categories: ["Architectural Fees"],
      ledger: [
        {
          id: "cost-architect",
          type: "costItem",
          label: "Architectural Fees",
          category: "Architectural Fees",
          description: "Concept drawings and layout iterations",
          amount: 9500,
          estimated: 12000,
          occurredOn: "2024-01-10T00:00:00.000Z",
          vendorId: null,
          vendorName: null,
        },
        {
          id: "taskcost-drafting",
          type: "taskCost",
          label: "Measure and Draft Layout",
          category: "Measure and Draft Layout",
          description: "As-built measurements and CAD drafting",
          amount: 1200,
          estimated: null,
          occurredOn: "2024-01-12T00:00:00.000Z",
          taskId: "task-drafting",
          taskName: "Measure and Draft Layout",
          vendorId: "vendor-artisan",
          vendorName: "Artisan Millwork Co.",
        },
      ],
      sparkline: [
        { date: "2024-01-10T00:00:00.000Z", total: 9500 },
        { date: "2024-01-12T00:00:00.000Z", total: 10700 },
      ],
    },
    {
      id: "phase-rough-in",
      name: "Structural & Rough-In",
      progress: 40,
      order: 2,
      totals: {
        actual: 6400,
        estimated: 56500,
        variance: -50100,
        costItemActual: 0,
        taskActual: 6400,
        phaseEstimate: 48000,
      },
      categories: ["Electrical"],
      ledger: [
        {
          id: "cost-electrical",
          type: "costItem",
          label: "Electrical",
          category: "Electrical",
          description: "Upgrade wiring and add task lighting circuits",
          amount: 0,
          estimated: 8500,
          occurredOn: "2024-01-18T00:00:00.000Z",
          vendorId: null,
          vendorName: null,
        },
        {
          id: "taskcost-electricians",
          type: "taskCost",
          label: "Install Electrical Rough-In",
          category: "Install Electrical Rough-In",
          description: "Electrical contractors rough-in labor",
          amount: 6400,
          estimated: null,
          occurredOn: "2024-01-22T00:00:00.000Z",
          taskId: "task-electrical",
          taskName: "Install Electrical Rough-In",
          vendorId: "vendor-lighting",
          vendorName: "Beam & Glow Lighting",
        },
      ],
      sparkline: [
        { date: "2024-01-18T00:00:00.000Z", total: 0 },
        { date: "2024-01-22T00:00:00.000Z", total: 6400 },
      ],
    },
    {
      id: "phase-finishing",
      name: "Finishing & Styling",
      progress: 0,
      order: 3,
      totals: {
        actual: 0,
        estimated: 50000,
        variance: -50000,
        costItemActual: 0,
        taskActual: 0,
        phaseEstimate: 32000,
      },
      categories: ["Cabinetry"],
      ledger: [
        {
          id: "cost-cabinetry",
          type: "costItem",
          label: "Cabinetry",
          category: "Cabinetry",
          description: "Custom quarter-sawn oak cabinetry",
          amount: 0,
          estimated: 18000,
          occurredOn: "2024-01-28T00:00:00.000Z",
          vendorId: null,
          vendorName: null,
        },
      ],
      sparkline: [{ date: "2024-01-28T00:00:00.000Z", total: 0 }],
    },
  ],
};

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: useQueryMock,
  };
});

vi.mock("@/contexts/ProjectContext", () => ({
  useProject: () => ({
    currentProject: { id: "proj-heritage-kitchen", name: "Historic Loft Kitchen" },
    isLoading: false,
  }),
}));

describe("BudgetPage", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
  });

  test("shows aggregated totals with task cost contributions", async () => {
    useQueryMock.mockReturnValue({
      data: defaultSummary,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      isFetching: false,
    });

    render(<BudgetPage />);

    const planningCard = await screen.findByTestId("budget-phase-card-phase-planning");
    expect(within(planningCard).getByText("Planning & Design")).toBeInTheDocument();
    expect(within(planningCard).getByText("$10,700")).toBeInTheDocument();
    expect(within(planningCard).getByTestId("badge-variance-phase-planning")).toHaveTextContent(
      "Under by $26,300",
    );
  });

  test("filters by vendor and exposes matching ledger entries", async () => {
    useQueryMock.mockReturnValue({
      data: defaultSummary,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      isFetching: false,
    });

    const user = userEvent.setup();
    render(<BudgetPage />);

    await user.click(await screen.findByTestId("chip-vendor-vendor-lighting"));

    const planningCard = await screen.findByTestId("budget-phase-card-phase-planning");
    expect(within(planningCard).getByText(/No ledger entries match/)).toBeInTheDocument();

    await user.click(await screen.findByTestId("button-budget-open-ledger-phase-rough-in"));

    expect(await screen.findByText("Beam & Glow Lighting")).toBeInTheDocument();
    expect(await screen.findByText("Electrical contractors rough-in labor")).toBeInTheDocument();
  });

  test("surfaces an error state and retries fetching", async () => {
    const refetchMock = vi.fn();
    useQueryMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Network down"),
      refetch: refetchMock,
      isFetching: false,
    });

    const user = userEvent.setup();
    render(<BudgetPage />);

    expect(await screen.findByTestId("alert-budget-error")).toBeInTheDocument();

    await user.click(screen.getByTestId("button-budget-retry"));

    expect(refetchMock).toHaveBeenCalled();
  });
});
