import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MediaLinkControl } from "@/components/MediaLinkControl";

const features = vi.hoisted(() => ({ showcaseVideo: true }));
vi.mock("@/hooks/useShowcaseFeatures", () => ({ useShowcaseFeatures: () => ({ data: features }) }));
beforeEach(() => { features.showcaseVideo = true; });

describe("media links", () => {
  it.each([["https://images.example.com/kitchen.jpg", "https://images.example.com/kitchen.jpg"], ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"], ["https://cdn.example.com/clip.webm", "https://cdn.example.com/clip.webm"]])("adds %s", async (input, expected) => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    render(<MediaLinkControl onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    fireEvent.change(screen.getByLabelText("Image or video link"), { target: { value: input } });
    fireEvent.click(screen.getByRole("button", { name: "Use link" }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith(expected));
  });
  it("allows image links on Free, blocks videos and preserves failed input", async () => {
    features.showcaseVideo = false;
    const onAdd = vi.fn().mockResolvedValue(undefined);
    render(<MediaLinkControl onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    fireEvent.change(screen.getByLabelText("Image or video link"), { target: { value: "https://youtu.be/dQw4w9WgXcQ" } });
    fireEvent.click(screen.getByRole("button", { name: "Use link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Plus");
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Image or video link"), { target: { value: "https://images.example.com/kitchen.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Use link" }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("https://images.example.com/kitchen.jpg"));
  });
});
