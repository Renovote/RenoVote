import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { ShowcaseStory, ShowcaseStoryContext } from "@/components/ShowcaseStory";

function story(text: string, onChange?: (anchor: string, text: string) => void) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ShowcaseStoryContext.Provider value={{ stories: { "card:idea": text }, onChange }}>
      <ShowcaseStory anchor="card:idea" editable={Boolean(onChange)} />
    </ShowcaseStoryContext.Provider>
  </QueryClientProvider>);
}

describe("optional showcase stories", () => {
  it("renders no empty public block, and preserves two paragraphs as safe text", () => {
    const empty = story("");
    expect(empty.container.querySelector(".showcase-story")).toBeNull();
    empty.unmount();
    const view = story("We kept the old tiles.\n\n<script>not HTML</script>");
    expect(view.container.querySelectorAll(".showcase-story-copy p")).toHaveLength(2);
    expect(view.container.querySelector("script")).toBeNull();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
  it("edits in place, validates paragraph count, and permits removing a story", async () => {
    const change = vi.fn();
    story("", change);
    fireEvent.click(screen.getByRole("button", { name: "Tell the story" }));
    fireEvent.change(screen.getByLabelText("Story text"), { target: { value: "One\n\nTwo\n\nThree" } });
    expect(screen.getByRole("button", { name: "Save story" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("one or two paragraphs");
    fireEvent.change(screen.getByLabelText("Story text"), { target: { value: "A reason.\n\nA memory." } });
    fireEvent.click(screen.getByRole("button", { name: "Save story" }));
    await waitFor(() => expect(change).toHaveBeenCalledWith("card:idea", "A reason.\n\nA memory."));
    fireEvent.click(screen.getByRole("button", { name: "Tell the story" }));
    fireEvent.change(screen.getByLabelText("Story text"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save story" }));
    await waitFor(() => expect(change).toHaveBeenLastCalledWith("card:idea", ""));
  });
});
