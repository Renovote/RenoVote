import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, test, expect, beforeEach, vi } from "vitest";

import BudgetPage from "@/pages/BudgetPage";
vi.mock("@/components/BudgetEntryEditor", () => ({ BudgetEntryEditor: () => null }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BudgetPage />
    </QueryClientProvider>,
  );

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

function mockBudgetQueries(overrides: {
  summary?: BudgetSummaryResponse;
  isError?: boolean;
  error?: Error | null;
  refetch?: () => void;
  isFetching?: boolean;
} = {}) {
  useQueryMock.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
    const kind = queryKey[2];
    if (kind === "budget-summary") {
      return {
        data: overrides.isError ? undefined : (overrides.summary ?? defaultSummary),
        isLoading: false,
        isError: overrides.isError ?? false,
        error: overrides.error ?? null,
        refetch: overrides.refetch ?? vi.fn(),
        isFetching: overrides.isFetching ?? false,
      };
    }
    if (kind === "tasks" || kind === "featured-items") return { data: [], isLoading: false };
    return { data: undefined, isLoading: false };
  });
}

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

  test("shows aggregated totals and a per-phase breakdown driven by the showcase chart", async () => {
    mockBudgetQueries();

    renderPage();

    expect(await screen.findByTestId("card-overview-budget")).toBeInTheDocument();
    const accordion = await screen.findByTestId("costs-accordion");
    expect(within(accordion).getByText("Planning & Design")).toBeInTheDocument();
    expect(within(accordion).getByText("$10,700")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(within(accordion).getByText("Planning & Design"));
    expect(await screen.findByText("Concept drawings and layout iterations")).toBeInTheDocument();
    expect(await screen.findByText("As-built measurements and CAD drafting")).toBeInTheDocument();
  });

  test("filters by vendor and narrows the chart's ledger entries", async () => {
    mockBudgetQueries();

    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByTestId("chip-vendor-vendor-lighting"));

    const accordion = await screen.findByTestId("costs-accordion");
    await user.click(within(accordion).getByText("Structural & Rough-In"));

    expect(await screen.findByText("Electrical contractors rough-in labor")).toBeInTheDocument();
    expect(screen.queryByText("Upgrade wiring and add task lighting circuits")).not.toBeInTheDocument();
  });

  test("surfaces an error state and retries fetching", async () => {
    const refetchMock = vi.fn();
    mockBudgetQueries({ isError: true, error: new Error("Network down"), refetch: refetchMock });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByTestId("alert-budget-error")).toBeInTheDocument();

    await user.click(screen.getByTestId("button-budget-retry"));

    expect(refetchMock).toHaveBeenCalled();
  });
});
