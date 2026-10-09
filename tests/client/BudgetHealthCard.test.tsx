import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { BudgetHealthCard } from "@/components/BudgetHealthCard";
import type { BudgetHealth } from "@contracts/budget";

const { request, invalidate, toast, health } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
  health: { value: undefined as unknown as BudgetHealth | undefined },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: health.value }),
}));

const base = (): BudgetHealth => ({
  projectId: "p", generatedAt: "2030-01-01T00:00:00Z",
  totals: { estimated: 10000, actual: 10400, variance: 400, variancePercent: 4 },
  contingency: null, committed: { actual: 10400, spentLines: 3 }, uncommitted: { estimated: 2000, openLines: 2 },
  biggestOverages: [], drift: null, toOrder: { count: 0, totalsByCurrency: {} },
});

beforeEach(() => {
  request.mockReset().mockResolvedValue(new Response("{}"));
  invalidate.mockClear();
  toast.mockClear();
  health.value = base();
});

function setup(canEdit = true) {
  render(<QueryClientProvider client={new QueryClient()}><BudgetHealthCard projectId="p" currency="USD" version="v1" canEdit={canEdit} /></QueryClientProvider>);
  return userEvent.setup();
}

test("shows what is spent and what is still only estimated", () => {
  setup();
  expect(screen.getByTestId("health-money")).toHaveTextContent("$10,400 spent across 3 lines");
  expect(screen.getByTestId("health-money")).toHaveTextContent("$2,000 still only estimated across 2 lines");
});

test("invites you to set a contingency, and saves one", async () => {
  const user = setup();
  expect(screen.getByTestId("health-contingency")).toHaveTextContent("No contingency set");
  await user.type(screen.getByLabelText("Percent of estimate"), "15");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/projects/p", { contingencyPercent: 15 }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/projects", "p", "budget-health"] });
});

test("clears the contingency when the field is emptied", async () => {
  health.value = { ...base(), contingency: { percent: 15, amount: 1500, used: 400, remaining: 1100, status: "ok" } };
  const user = setup();
  await user.clear(screen.getByLabelText("Percent of estimate"));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/projects/p", { contingencyPercent: null }));
});

test("does not send an out-of-range percentage", async () => {
  const user = setup();
  await user.type(screen.getByLabelText("Percent of estimate"), "150");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
  expect(request).not.toHaveBeenCalled();
});

test("shows what is left of the contingency and warns when it runs low", () => {
  health.value = { ...base(), contingency: { percent: 15, amount: 1500, used: 1300, remaining: 200, status: "low" } };
  setup();
  const summary = screen.getByTestId("contingency-summary");
  expect(summary).toHaveTextContent("$200 of $1,500 left");
  expect(summary).toHaveTextContent("Running low");
  expect(summary).toHaveTextContent("$1,300 used");
});

test("explains the drift and where it leaves the project", () => {
  health.value = { ...base(), drift: { percent: 10, kind: "over", comparedLines: 3, projectedTotal: 12700 } };
  setup();
  const drift = screen.getByTestId("health-drift");
  expect(drift).toHaveTextContent("running about 10% over");
  expect(drift).toHaveTextContent("$12,700");
  expect(drift).toHaveTextContent("adjust the lines you have not bought yet");
});

test("lists the biggest overages with amount and percentage", () => {
  health.value = { ...base(), biggestOverages: [{ id: "a", label: "Cabinets", phase: "Kitchen", over: 600, percent: 12 }, { id: "b", label: "Surprise", phase: "Kitchen", over: 250, percent: null }] };
  setup();
  const list = screen.getByTestId("health-overages");
  expect(list).toHaveTextContent("Cabinets");
  expect(list).toHaveTextContent("+$600 (12%)");
  expect(list).toHaveTextContent("+$250");
});

test("mentions chosen products that have not been ordered", () => {
  health.value = { ...base(), toOrder: { count: 2, totalsByCurrency: { USD: 500 } } };
  setup();
  expect(screen.getByTestId("health-to-order")).toHaveTextContent("2 chosen products are not ordered yet ($500 listed)");
});

test("hides the editing form from someone who cannot edit", () => {
  setup(false);
  expect(screen.queryByLabelText("Percent of estimate")).not.toBeInTheDocument();
});
