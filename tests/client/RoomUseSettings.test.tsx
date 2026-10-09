import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { RoomUseSettings } from "@/components/decisions/RoomUseSettings";
import type { DecisionDto } from "@contracts/decisions";

const { request, invalidate, toast, members } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
  members: { value: [] as unknown[] },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: members.value }),
}));

const people = [
  { userId: "me", user: { firstName: "Avery", lastName: "Stone" } },
  { userId: "partner", user: { firstName: "Sam", lastName: "Stone" } },
];
const decision = (settings: Partial<DecisionDto["settings"]> = {}): DecisionDto =>
  ({ id: "d1", projectId: "p", version: 1, settings: { pickCount: 5, proposalsPerPerson: 5, participantUserIds: null, ...settings } }) as DecisionDto;

beforeEach(() => {
  request.mockReset().mockResolvedValue(new Response("{}"));
  invalidate.mockClear();
  members.value = people;
});

function setup(d = decision()) {
  render(<QueryClientProvider client={new QueryClient()}><RoomUseSettings decision={d} /></QueryClientProvider>);
  return userEvent.setup();
}

test("shows the current settings with everyone ticked when everyone is asked", () => {
  setup();
  expect(screen.getByRole("checkbox", { name: "Avery Stone" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Sam Stone" })).toBeChecked();
});

test("saves everyone as no list, so people who join later are included", async () => {
  const user = setup();
  await user.click(screen.getByTestId("button-save-room-settings"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/decisions/d1", { settings: { pickCount: 5, proposalsPerPerson: 5, participantUserIds: null } }));
});

test("saves the chosen people and the new limits", async () => {
  const user = setup();
  await user.click(screen.getByRole("checkbox", { name: "Sam Stone" }));
  await user.click(screen.getByRole("combobox", { name: "Keep up to" }));
  await user.click(await screen.findByRole("option", { name: "3 uses" }));
  await user.click(screen.getByRole("combobox", { name: "Each person can put forward up to" }));
  await user.click(await screen.findByRole("option", { name: "10 uses" }));
  await user.click(screen.getByTestId("button-save-room-settings"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PATCH", "/api/decisions/d1", { settings: { pickCount: 3, proposalsPerPerson: 10, participantUserIds: ["me"] } }));
});

test("starts from a list that already leaves someone out", () => {
  setup(decision({ participantUserIds: ["me"] }));
  expect(screen.getByRole("checkbox", { name: "Avery Stone" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Sam Stone" })).not.toBeChecked();
});

test("will not save with nobody chosen", async () => {
  const user = setup();
  await user.click(screen.getByRole("checkbox", { name: "Avery Stone" }));
  await user.click(screen.getByRole("checkbox", { name: "Sam Stone" }));
  expect(screen.getByTestId("button-save-room-settings")).toBeDisabled();
});
