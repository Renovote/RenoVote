import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { RoomUseControl } from "@/components/floorplan/RoomUseControl";
import { RoomUseProposals } from "@/components/decisions/RoomUseProposals";
import type { DecisionDto, RoomUseSummary } from "@contracts/decisions";

const { request, invalidate, toast, navigate, data, auth } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
  navigate: vi.fn(),
  data: { summaries: [] as RoomUseSummary[], members: [] as unknown[] },
  auth: { user: { id: "me" } },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("wouter", async (original) => ({ ...(await original<typeof import("wouter")>()), useLocation: () => ["/floorplan", navigate] }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({ data: queryKey.includes("members") ? data.members : data.summaries }),
}));

const members = [
  { userId: "me", role: "owner", user: { firstName: "Avery", lastName: "Stone" } },
  { userId: "partner", role: "collaborator", user: { firstName: "Sam", lastName: "Stone" } },
  { userId: "kid", role: "viewer", user: { firstName: "Kit", lastName: "Stone" } },
];

beforeEach(() => {
  request.mockReset().mockResolvedValue(new Response(JSON.stringify({ id: "new-decision" })));
  invalidate.mockClear();
  toast.mockClear();
  navigate.mockClear();
  data.summaries = [];
  data.members = members;
});

function wrap(node: React.ReactNode) {
  render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
  return userEvent.setup();
}

test("offers to start deciding what a room is for when nobody has", () => {
  wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  expect(screen.getByTestId("button-room-use-r1")).toHaveTextContent("What is it for?");
});

test("hides the start button from viewers, who can still follow a vote", () => {
  data.members = members.map((member) => (member.userId === "me" ? { ...member, role: "viewer" } : member));
  wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  expect(screen.queryByTestId("button-room-use-r1")).not.toBeInTheDocument();
});

test("starts it for everyone by default and goes to the new decision", async () => {
  const user = wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  await user.click(screen.getByTestId("button-room-use-r1"));
  expect(screen.getByRole("heading", { name: "What is Kitchen for?" })).toBeInTheDocument();
  await user.click(screen.getByTestId("button-start-room-use"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/projects/p/rooms/r1/use-decision", { pickCount: 5, proposalsPerPerson: 5, participantUserIds: undefined }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith("/decisions/new-decision"));
});

test("asks only the people left ticked, and a smaller number of uses", async () => {
  const user = wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Parents' room" />);
  await user.click(screen.getByTestId("button-room-use-r1"));
  await user.click(screen.getByRole("checkbox", { name: "Kit Stone" }));
  await user.click(screen.getByRole("combobox", { name: "Keep up to" }));
  await user.click(await screen.findByRole("option", { name: "3 uses" }));
  await user.click(screen.getByTestId("button-start-room-use"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/projects/p/rooms/r1/use-decision", { pickCount: 3, proposalsPerPerson: 5, participantUserIds: ["me", "partner"] }));
});

test("lets someone deciding alone allow up to ten uses", async () => {
  const user = wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Study" />);
  await user.click(screen.getByTestId("button-room-use-r1"));
  await user.click(screen.getByRole("combobox", { name: "Each person can put forward up to" }));
  await user.click(await screen.findByRole("option", { name: "10 uses" }));
  await user.click(screen.getByTestId("button-start-room-use"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/projects/p/rooms/r1/use-decision", expect.objectContaining({ proposalsPerPerson: 10 })));
});

test("will not start with nobody chosen", async () => {
  const user = wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  await user.click(screen.getByTestId("button-room-use-r1"));
  for (const name of ["Avery Stone", "Sam Stone", "Kit Stone"]) await user.click(screen.getByRole("checkbox", { name }));
  expect(screen.getByTestId("button-start-room-use")).toBeDisabled();
});

test("tells you when it could not start", async () => {
  request.mockRejectedValue(new Error("Only collaborators can do that"));
  const user = wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  await user.click(screen.getByTestId("button-room-use-r1"));
  await user.click(screen.getByTestId("button-start-room-use"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", description: "Only collaborators can do that" })));
  expect(navigate).not.toHaveBeenCalled();
});

test("shows the agreed uses on a decided room, with a way back to how it was decided", () => {
  data.summaries = [{ roomId: "r1", decisionId: "d9", status: "decided", uses: ["Seat four", "Homework while cooking"], participants: 3 }];
  wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  const group = screen.getByLabelText("Kitchen is for");
  expect(within(group).getByText("Seat four")).toBeInTheDocument();
  expect(within(group).getByText("Homework while cooking")).toBeInTheDocument();
  expect(screen.getByTestId("link-room-use-r1")).toHaveAttribute("href", "/decisions/d9");
  expect(screen.getByTestId("link-room-use-r1")).toHaveTextContent("See how it was decided");
  expect(screen.queryByTestId("button-room-use-r1")).not.toBeInTheDocument();
});

test("shows where the conversation stands while it is open, without revealing any uses", () => {
  data.summaries = [{ roomId: "r1", decisionId: "d9", status: "voting", uses: [], participants: 3 }];
  wrap(<RoomUseControl projectId="p" roomId="r1" roomName="Kitchen" />);
  expect(screen.getByTestId("link-room-use-r1")).toHaveTextContent("Deciding what it is for · Voting");
});

const roomDecision = (permissions: DecisionDto["permissions"], mineTitles: string[] = []): DecisionDto => ({
  id: "d1", kind: "room_use", roomId: "r1", projectId: "p", title: "What is Kitchen for?", description: null, status: "collecting",
  currentRound: 0, currentCycle: 1, settings: { pickCount: 5 } as never, dueAt: null, outcomeMode: null, decidedAt: null, decidedByUserId: null,
  version: 1, createdAt: null, updatedAt: null, combinationCount: 0, permissions,
  slots: [{ id: "s", name: "Uses", sortOrder: 0, weight: 1, candidates: mineTitles.map((title, i) => ({
    id: `l${i}`, ideaId: `i${i}`, addedById: "me", state: "candidate" as const, declinedInRound: null, declineReason: null,
    idea: { id: `i${i}`, title, description: null, imageUrls: null, estimatedCost: null, isArchived: false },
  })) }],
});

test("lets you put a use forward, and shows how many you have left", async () => {
  const user = wrap(<RoomUseProposals decision={roomDecision({ canManage: false, canPropose: true, proposalsUsed: 1, proposalsLimit: 5, totalProposals: 1 }, ["Seat four"])} />);
  expect(screen.getByTestId("room-use-count")).toHaveTextContent("You have put forward 1 of 5");
  await user.type(screen.getByLabelText("A use for this room"), "A place for homework");
  await user.click(screen.getByTestId("button-add-use"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/decisions/d1/proposals", { title: "A place for homework" }));
});

test("shows only your own uses and lets you withdraw one", async () => {
  const user = wrap(<RoomUseProposals decision={roomDecision({ canManage: false, canPropose: true, proposalsUsed: 2, proposalsLimit: 5 }, ["Seat four", "Store groceries"])} />);
  const list = screen.getByRole("list", { name: "Your uses" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "Withdraw Seat four" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("DELETE", "/api/decisions/d1/proposals/l0", undefined));
});

test("explains when you have used all your uses, or are not one of the people asked", () => {
  wrap(<RoomUseProposals decision={roomDecision({ canManage: false, canPropose: false, proposalsUsed: 5, proposalsLimit: 5 }, ["a", "b", "c", "d", "e"])} />);
  expect(screen.getByRole("status")).toHaveTextContent("all 5 of your uses");
  expect(screen.queryByTestId("button-add-use")).not.toBeInTheDocument();
});

test("tells a collaborator how many uses exist without revealing what they say", () => {
  wrap(<RoomUseProposals decision={roomDecision({ canManage: true, canPropose: true, proposalsUsed: 1, proposalsLimit: 5, totalProposals: 4 }, ["Mine"])} />);
  expect(screen.getByTestId("room-use-count")).toHaveTextContent("4 uses have been put forward in all");
  expect(screen.getByTestId("room-use-count")).toHaveTextContent("hidden until you open voting");
});
