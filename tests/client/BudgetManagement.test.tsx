import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { BudgetManagement } from "@/components/BudgetManagement";
import type { Project } from "@contracts/models";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: vi.fn() }, getQueryFn: () => async () => null }));
vi.mock("@tanstack/react-query", async importOriginal => ({
  ...await importOriginal<typeof import("@tanstack/react-query")>(),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({ data: queryKey[2] === "ideas" ? [{ estimatedCost: "100", actualCost: "80" }] : [] }),
}));
beforeEach(() => request.mockReset().mockResolvedValue(new Response("{}")));
test("saves explicit zero and clears a manual amount back to automatic", async () => {
  const user = userEvent.setup();
  const project = { id: "p1", estimatedBudget: "200", actualBudget: "90" } as Project;
  render(<QueryClientProvider client={new QueryClient()}><BudgetManagement project={project} /></QueryClientProvider>);
  await user.clear(screen.getByLabelText("Estimated budget ($)"));
  await user.type(screen.getByLabelText("Estimated budget ($)"), "0");
  await user.clear(screen.getByLabelText("Actual project cost ($)"));
  await user.click(screen.getByRole("button", { name: "Save budget" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/projects/p1", { estimatedBudget: "0", actualBudget: null }));
});
