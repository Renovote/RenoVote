import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi, beforeEach } from "vitest";
import { ItemVisibilitySettings } from "@/components/ItemVisibilitySettings";
import type { Phase, PhaseVisibilityOverride } from "@contracts/models";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", () => ({
  apiRequest: request,
  queryClient: { invalidateQueries: vi.fn() },
}));

beforeEach(() => request.mockReset().mockResolvedValue(new Response("{}")));

// SQLite has no native boolean column type, so a legacy row can come back with
// 0/1 integers instead of real booleans for showPrice/showProgress/showDates.
const legacyNumericOverride = {
  id: "override-1",
  phaseId: "phase-1",
  showPrice: 1,
  showProgress: 0,
  showDates: 1,
} as unknown as PhaseVisibilityOverride;

const phase = { id: "phase-1", name: "Planning", isPublic: true } as Phase;

test("normalizes legacy numeric override values before re-sending them", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ItemVisibilitySettings
        inline
        compact
        open
        onClose={() => {}}
        type="phase"
        item={phase}
        override={legacyNumericOverride}
        projectId="project-1"
      />
    </QueryClientProvider>,
  );

  // Toggle "Show progress" (currently off) on; the request should only ever
  // contain real booleans, never the raw 0/1 this override was seeded with.
  fireEvent.click(screen.getByTestId("toggle-progress"));

  await waitFor(() => expect(request).toHaveBeenCalledWith(
    "PUT",
    "/api/phases/phase-1/visibility-override",
    { showPrice: true, showProgress: true, showDates: true },
  ));
});
