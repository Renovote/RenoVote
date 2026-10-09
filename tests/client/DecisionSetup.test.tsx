import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { DecisionSetup } from "@/components/decisions/DecisionSetup";
import type { DecisionDto } from "@contracts/decisions";

const { request, invalidate, toast, ideas } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
  ideas: { value: [] as Array<{ id: string; title: string; isArchived: boolean }> },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: ideas.value }),
}));

const decision = (overrides: Partial<DecisionDto> = {}): DecisionDto => ({
  id: "d1",
  kind: "choice",
  roomId: null,
  projectId: "p1",
  title: "Backsplash",
  description: null,
  status: "collecting",
  currentRound: 0,
  currentCycle: 1,
  settings: {} as never,
  dueAt: null,
  outcomeMode: null,
  decidedAt: null,
  decidedByUserId: null,
  version: 1,
  createdAt: null,
  updatedAt: null,
  combinationCount: 0,
  slots: [{ id: "s1", name: "Choice", sortOrder: 0, weight: 1, candidates: [] }],
  ...overrides,
});

beforeEach(() => {
  ideas.value = [
    { id: "i1", title: "Cream tile", isArchived: false },
    { id: "i2", title: "Sage tile", isArchived: false },
    { id: "i3", title: "Marble tile", isArchived: false },
    { id: "i4", title: "Old tile", isArchived: true },
  ];
  request.mockReset().mockResolvedValue(new Response(JSON.stringify({ alsoIn: [] })));
  invalidate.mockClear();
  toast.mockClear();
});

function setup(d = decision(), canEdit = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DecisionSetup decision={d} canEdit={canEdit} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test("several quick picks become one save of the whole list, not each one overwriting the last", async () => {
  const user = setup();
  await user.click(screen.getByTestId("button-add-ideas-s1"));
  await user.click(screen.getByRole("checkbox", { name: "Cream tile" }));
  await user.click(screen.getByRole("checkbox", { name: "Sage tile" }));
  await user.click(screen.getByRole("checkbox", { name: "Marble tile" }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledWith("PUT", "/api/decisions/d1/slots/s1/ideas", { ideaIds: ["i1", "i2", "i3"] });
});

test("unticking removes just that idea from the saved list", async () => {
  const d = decision({
    slots: [{ id: "s1", name: "Choice", sortOrder: 0, weight: 1, candidates: [
      { id: "l1", ideaId: "i1", addedById: null, state: "candidate", declinedInRound: null, declineReason: null, idea: { id: "i1", title: "Cream tile", description: null, imageUrls: null, estimatedCost: null, isArchived: false } },
      { id: "l2", ideaId: "i2", addedById: null, state: "candidate", declinedInRound: null, declineReason: null, idea: { id: "i2", title: "Sage tile", description: null, imageUrls: null, estimatedCost: null, isArchived: false } },
    ] }],
    combinationCount: 2,
  });
  const user = setup(d);
  await user.click(screen.getByTestId("button-add-ideas-s1"));
  await user.click(screen.getByRole("checkbox", { name: "Cream tile" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PUT", "/api/decisions/d1/slots/s1/ideas", { ideaIds: ["i2"] }));
});

test("does not offer archived ideas, and filters by search", async () => {
  const user = setup();
  await user.click(screen.getByTestId("button-add-ideas-s1"));
  expect(screen.queryByRole("checkbox", { name: "Old tile" })).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("Search ideas"), "sage");
  expect(screen.getByRole("checkbox", { name: "Sage tile" })).toBeInTheDocument();
  expect(screen.queryByRole("checkbox", { name: "Cream tile" })).not.toBeInTheDocument();
});

test("tells you, without blocking, when an idea is already in another open decision", async () => {
  request.mockResolvedValue(new Response(JSON.stringify({ alsoIn: [{ ideaId: "i1", decisionId: "d2", decisionTitle: "Kitchen palette" }] })));
  const user = setup();
  await user.click(screen.getByTestId("button-add-ideas-s1"));
  await user.click(screen.getByRole("checkbox", { name: "Cream tile" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Heads up", description: expect.stringContaining("Kitchen palette") })));
});

test("disables an idea that is already in another slot of the same decision", async () => {
  const d = decision({
    slots: [
      { id: "s1", name: "Trim", sortOrder: 0, weight: 1, candidates: [] },
      { id: "s2", name: "Cabinets", sortOrder: 1, weight: 1, candidates: [
        { id: "l1", ideaId: "i1", addedById: null, state: "candidate", declinedInRound: null, declineReason: null, idea: { id: "i1", title: "Cream tile", description: null, imageUrls: null, estimatedCost: null, isArchived: false } },
      ] },
    ],
  });
  const user = setup(d);
  await user.click(screen.getByTestId("button-add-ideas-s1"));
  expect(screen.getByRole("checkbox", { name: /Cream tile/ })).toBeDisabled();
});

test("shows no editing controls to someone who cannot manage the decision", () => {
  setup(decision(), false);
  expect(screen.queryByTestId("button-add-ideas-s1")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("New slot name")).not.toBeInTheDocument();
});

test("warns, but does not block, when there are many combinations", () => {
  setup(decision({ combinationCount: 40 }));
  expect(screen.getByRole("status")).toHaveTextContent("40 combinations");
});

test("explains that a composite decision picks the best combination", () => {
  setup(decision({ slots: [
    { id: "s1", name: "Trim", sortOrder: 0, weight: 1, candidates: [] },
    { id: "s2", name: "Cabinets", sortOrder: 1, weight: 1, candidates: [] },
  ] }));
  expect(screen.getByText(/best combination/)).toBeInTheDocument();
});
