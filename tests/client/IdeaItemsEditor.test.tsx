import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { IdeaItemsEditor } from "@/components/IdeaItemsEditor";

const { request, invalidate } = vi.hoisted(() => ({ request: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate }, getQueryFn: () => async () => null }));
vi.mock("@tanstack/react-query", async original => ({
  ...await original<typeof import("@tanstack/react-query")>(),
  useQuery: () => ({ data: [
    { id: "a", ideaId: "idea", name: "Cabinets", observedPrice: "100", purchasedPrice: "90", currency: "USD", isPublic: true },
    { id: "b", ideaId: "idea", name: "Wall repair", currency: "USD", isPublic: false },
    { id: "c", ideaId: "other", name: "Other idea's item", currency: "USD", isPublic: false },
  ] }),
}));
beforeEach(() => {
  request.mockReset().mockResolvedValue(new Response("{}"));
  invalidate.mockClear();
});
function setup() {
  render(<QueryClientProvider client={new QueryClient()}><IdeaItemsEditor ideaId="idea" projectId="project" /></QueryClientProvider>);
  return userEvent.setup();
}
test("edits one of multiple linked items without changing the other items", async () => {
  const user = setup();
  expect(screen.getByText("Cabinets")).toBeInTheDocument();
  expect(screen.getByText("Wall repair")).toBeInTheDocument();
  expect(screen.queryByText("Other idea's item")).not.toBeInTheDocument();
  await user.click(screen.getAllByRole("button", { name: "Change item name" })[0]);
  await user.clear(screen.getByLabelText("Item name"));
  await user.type(screen.getByLabelText("Item name"), "Oak cabinets");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/featured-items/a", { name: "Oak cabinets" }));
  expect(request).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/projects", "project", "budget-summary"] }));
});
test("adds an item, validates it, and preserves an explicit zero price", async () => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add item" }));
  await user.click(screen.getByRole("button", { name: "Save item" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Enter an item name");
  expect(request).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("Name"), "Appliances");
  await user.type(screen.getByLabelText("MSRP"), "0");
  await user.type(screen.getByLabelText("Product link"), "#");
  await user.click(screen.getByRole("button", { name: "Save item" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/ideas/idea/featured-items", expect.objectContaining({ name: "Appliances", observedPrice: "0", sourceUrl: "#" })));
});
test("confirms removal and keeps edits open when a save fails", async () => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Remove Wall repair" }));
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Confirm removal" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("DELETE", "/api/featured-items/b", undefined));
  request.mockRejectedValueOnce(new Error("Unable to save"));
  await user.click(screen.getAllByRole("button", { name: "Change item name" })[0]);
  await user.clear(screen.getByLabelText("Item name"));
  await user.type(screen.getByLabelText("Item name"), "New cabinets");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getAllByRole("alert").some(alert => alert.textContent?.includes("Unable to save"))).toBe(true));
  expect(screen.getByLabelText("Item name")).toHaveValue("New cabinets");
});

test("saves buying details as numbers and trimmed text, and rejects a bad lead time", async () => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add item" }));
  await user.type(screen.getByLabelText("Name"), "Faucet");
  await user.click(screen.getByText("Buying details (private)"));
  await user.type(screen.getByLabelText("Lead time (days)"), "2.5");
  await user.click(screen.getByRole("button", { name: "Save item" }));
  expect(screen.getByRole("alert")).toHaveTextContent("whole numbers");
  expect(request).not.toHaveBeenCalled();

  await user.clear(screen.getByLabelText("Lead time (days)"));
  await user.type(screen.getByLabelText("Lead time (days)"), "21");
  await user.type(screen.getByLabelText("Dimensions"), "  8 x 12 in  ");
  await user.type(screen.getByLabelText("Spares to keep"), "2");
  await user.click(screen.getByRole("button", { name: "Save item" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/ideas/idea/featured-items", expect.objectContaining({
    name: "Faucet", leadTimeDays: 21, spareQuantity: 2, dimensions: "8 x 12 in", finish: null, purchaseStatus: "considering",
  })));
});
