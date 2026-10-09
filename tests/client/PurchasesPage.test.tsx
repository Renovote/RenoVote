import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import PurchasesPage from "@/pages/PurchasesPage";
import type { PurchaseListItem } from "@contracts/purchases";

const { request, invalidate, toast, purchases } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
  purchases: { value: [] as PurchaseListItem[] },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/contexts/ProjectContext", () => ({ useProject: () => ({ currentProject: { id: "p1" }, isLoading: false }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: purchases.value, isLoading: false }),
}));

const item = (overrides: Partial<PurchaseListItem>): PurchaseListItem => ({
  id: "i", ideaId: "idea", ideaTitle: "Backsplash", name: "Tile", imageUrl: null, sourceUrl: null, retailerName: null, currency: "USD",
  observedPrice: null, purchasedPrice: null, purchaseStatus: "chosen", orderedAt: null, deliveredAt: null, installedAt: null,
  leadTimeDays: null, dimensions: null, finish: null, material: null, warrantyNote: null, returnPolicy: null, batchNote: null,
  spareQuantity: null, receiptUrl: null, taskId: null, taskName: null, taskStart: null, orderBy: null, urgency: null, ...overrides,
});

beforeEach(() => {
  request.mockReset().mockResolvedValue(new Response("{}"));
  invalidate.mockClear();
  toast.mockClear();
  purchases.value = [
    item({ id: "later", name: "Faucet", orderBy: "2031-03-01T00:00:00.000Z", leadTimeDays: 20, urgency: "ok", taskName: "Plumbing", taskStart: "2031-03-21T00:00:00.000Z" }),
    item({ id: "urgent", name: "Cabinets", orderBy: "2030-01-01T00:00:00.000Z", leadTimeDays: 60, urgency: "overdue", taskName: "Install cabinets" }),
    item({ id: "nodate", name: "Paint", purchaseStatus: "considering" }),
    item({ id: "bought", name: "Sink", purchaseStatus: "ordered", purchasedPrice: "250" }),
    item({ id: "here", name: "Floor", purchaseStatus: "delivered", deliveredAt: "2030-05-05T00:00:00.000Z" }),
  ];
});

function setup() {
  render(<QueryClientProvider client={new QueryClient()}><PurchasesPage /></QueryClientProvider>);
  return userEvent.setup();
}

test("lists what still needs ordering with the most urgent first, and counts each stage", () => {
  setup();
  const rows = screen.getAllByTestId(/^purchase-/).map((row) => row.getAttribute("data-testid"));
  expect(rows).toEqual(["purchase-urgent", "purchase-later", "purchase-nodate"]);
  expect(screen.getByTestId("tab-to-order")).toHaveTextContent("To order (3)");
  expect(screen.getByTestId("tab-ordered")).toHaveTextContent("Ordered (1)");
  expect(screen.getByTestId("tab-delivered")).toHaveTextContent("Delivered (1)");
  expect(screen.getByTestId("tab-installed")).toHaveTextContent("Installed (0)");
});

test("warns about products that must be ordered now, and shows the order-by date and lead time", () => {
  setup();
  expect(screen.getByTestId("urgent-banner")).toHaveTextContent("1 product needs ordering now");
  expect(screen.getByTestId("urgency-urgent")).toHaveTextContent("Order now");
  expect(screen.getByTestId("order-by-urgent")).toHaveTextContent("60 day lead time");
  expect(screen.getByTestId("order-by-later")).toHaveTextContent("20 day lead time");
  expect(screen.queryByTestId("urgency-later")).not.toBeInTheDocument();
});

test("explains how to get an order-by date when there is a lead time but no task start", () => {
  purchases.value = [item({ id: "x", name: "Window", leadTimeDays: 90 })];
  setup();
  expect(screen.getByText(/90 day lead time. Add the idea to a task with a start date/)).toBeInTheDocument();
});

test("moves between stages with the tabs", async () => {
  const user = setup();
  await user.click(screen.getByTestId("tab-ordered"));
  expect(screen.getByTestId("purchase-bought")).toHaveTextContent("$250.00");
  expect(screen.queryByTestId("purchase-urgent")).not.toBeInTheDocument();
  await user.click(screen.getByTestId("tab-installed"));
  expect(screen.getByText("Nothing here right now.")).toBeInTheDocument();
});

test("changes a product's status and refreshes the list", async () => {
  const user = setup();
  const row = screen.getByTestId("purchase-urgent");
  await user.click(within(row).getByTestId("status-urgent"));
  await user.click(await screen.findByRole("option", { name: "Ordered" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/featured-items/urgent", { purchaseStatus: "ordered" }));
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/projects", "p1", "purchases"] }));
});

test("tells you when the update fails", async () => {
  request.mockRejectedValue(new Error("nope"));
  const user = setup();
  await user.click(within(screen.getByTestId("purchase-later")).getByTestId("status-later"));
  await user.click(await screen.findByRole("option", { name: "Installed" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
});

test("explains an empty project", () => {
  purchases.value = [];
  setup();
  expect(screen.getByText(/No products yet/)).toBeInTheDocument();
  expect(screen.queryByTestId("urgent-banner")).not.toBeInTheDocument();
});
