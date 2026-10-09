import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { ScoreControl, formatAverage } from "@/components/ScoreControl";

const { request, invalidate, toast, auth } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
  auth: { user: { id: "me" } as { id: string } | null },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

beforeEach(() => {
  request.mockReset().mockResolvedValue(new Response("{}"));
  invalidate.mockClear();
  toast.mockClear();
  auth.user = { id: "me" };
});

function setup(props: Partial<React.ComponentProps<typeof ScoreControl>> = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ScoreControl ideaId="idea" average={null} count={0} myScore={null} {...props} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test("formats the average to one decimal and shows a dash when nobody has scored", () => {
  expect(formatAverage(8)).toBe("8.0");
  expect(formatAverage(7.25)).toBe("7.3");
  expect(formatAverage(null)).toBe("–");
});

test("shows the group average and count, and invites you to rate when you have not", () => {
  setup({ average: 8.5, count: 2 });
  expect(screen.getByTestId("text-score-average")).toHaveTextContent("8.5");
  expect(screen.getByTestId("text-score-count")).toHaveTextContent("2 scores");
  expect(screen.getByTestId("button-score")).toHaveTextContent("Rate");
});

test("says so when there are no scores yet and uses the singular for one", () => {
  setup();
  expect(screen.getByTestId("text-score-count")).toHaveTextContent("No scores yet");
});

test("shows your own score from the server so it survives a reload", () => {
  setup({ average: 7, count: 1, myScore: 7 });
  expect(screen.getByTestId("text-score-count")).toHaveTextContent("1 score");
  expect(screen.getByTestId("button-score")).toHaveTextContent("You: 7");
  expect(screen.getByTestId("button-score")).toHaveAccessibleName("Your score is 7 out of 10. Change it");
});

test("is read-only when nobody is signed in", () => {
  auth.user = null;
  setup({ average: 6, count: 3 });
  expect(screen.getByTestId("text-score-average")).toHaveTextContent("6.0");
  expect(screen.queryByTestId("button-score")).not.toBeInTheDocument();
});

test("is read-only when asked to be, even if signed in", () => {
  setup({ readOnly: true });
  expect(screen.queryByTestId("button-score")).not.toBeInTheDocument();
});

test("offers scores 1 to 10 and saves the one you pick", async () => {
  const user = setup();
  await user.click(screen.getByTestId("button-score"));
  for (let score = 1; score <= 10; score += 1) expect(screen.getByTestId(`button-score-${score}`)).toBeInTheDocument();
  expect(screen.queryByTestId("button-score-11")).not.toBeInTheDocument();
  await user.click(screen.getByTestId("button-score-7"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PUT", "/api/ideas/idea/score", { score: 7 }));
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/projects"] }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/tasks"] });
});

test("marks your current score as pressed and lets you clear it", async () => {
  const user = setup({ average: 4, count: 1, myScore: 4 });
  await user.click(screen.getByTestId("button-score"));
  expect(screen.getByTestId("button-score-4")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByTestId("button-score-5")).toHaveAttribute("aria-pressed", "false");
  await user.click(screen.getByTestId("button-score-clear"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("DELETE", "/api/ideas/idea/score"));
});

test("does not offer to clear a score you have not given", async () => {
  const user = setup();
  await user.click(screen.getByTestId("button-score"));
  expect(screen.queryByTestId("button-score-clear")).not.toBeInTheDocument();
});

test("tells you when saving fails", async () => {
  request.mockRejectedValue(new Error("nope"));
  const user = setup();
  await user.click(screen.getByTestId("button-score"));
  await user.click(screen.getByTestId("button-score-3"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
  expect(invalidate).not.toHaveBeenCalled();
});
