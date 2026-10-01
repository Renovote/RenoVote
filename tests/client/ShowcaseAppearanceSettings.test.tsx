import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShowcaseAppearanceSettings } from "@/components/ShowcaseAppearanceSettings";
import type { Project } from "@contracts/models";

const state = vi.hoisted(() => ({ paid: true, request: vi.fn() }));
vi.mock("@/hooks/useShowcaseFeatures", () => ({ useShowcaseFeatures: () => ({ data: { showcaseNotes: state.paid, showcasePersonalization: state.paid } }) }));
vi.mock("@/lib/queryClient", () => ({ apiRequest: state.request, queryClient: { invalidateQueries: vi.fn() } }));
const project = { id: "p", autoPublish: false, showcaseCopy: { stories: { "section:hero": "Keep my story" }, theme: { palette: "forest", font: "editorial" } } } as unknown as Project;
const setup = () => render(<QueryClientProvider client={new QueryClient()}><ShowcaseAppearanceSettings project={project} /></QueryClientProvider>);
beforeEach(() => { state.paid = true; state.request.mockReset().mockResolvedValue({}); });

describe("paid showcase appearance settings", () => {
  it("does not expose customization controls on free plans", () => {
    state.paid = false;
    setup();
    expect(screen.queryByLabelText("Showcase color palette")).not.toBeInTheDocument();
    expect(screen.getByText(/stories are available on every plan/i)).toBeInTheDocument();
  });
  it("previews a preset and saves only appearance, leaving stories and notes intact", async () => {
    setup();
    fireEvent.click(screen.getByRole("radio", { name: "Ocean" }));
    fireEvent.click(screen.getByRole("radio", { name: "Classic" }));
    expect(screen.getByLabelText("Appearance preview")).toHaveAttribute("data-showcase-palette", "ocean");
    fireEvent.click(screen.getByRole("button", { name: "Save appearance" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("PATCH", "/api/projects/p", { showcaseCopy: { theme: { palette: "ocean", font: "classic" } } }));
    fireEvent.click(screen.getByRole("button", { name: "Reset appearance" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("PATCH", "/api/projects/p", { showcaseCopy: { theme: null } }));
  });
});
