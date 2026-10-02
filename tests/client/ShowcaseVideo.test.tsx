import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShowcaseVideoContext, ShowcaseVideoSurface } from "@/components/ShowcaseVideo";
import { showcaseVideoSchema } from "@contracts/showcase-video";

vi.mock("react-player", () => ({ default: (props: any) => <div data-testid="video-player" data-src={props.src} data-autoplay={props.autoPlay} data-muted={props.muted} /> }));

describe("inline showcase video", () => {
  it("keeps the existing picture and hides editing controls for viewers", () => {
    render(<ShowcaseVideoSurface anchor="section:hero"><img alt="Existing picture" /></ShowcaseVideoSurface>);
    expect(screen.getByAltText("Existing picture")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Use video" })).not.toBeInTheDocument();
  });
  it("adds a normalized link from the media surface", () => {
    const onChange = vi.fn();
    render(<ShowcaseVideoContext.Provider value={{ videos: {}, projectId: "p", onChange }}><ShowcaseVideoSurface anchor="card:idea"><img alt="Existing picture" /></ShowcaseVideoSurface></ShowcaseVideoContext.Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Use video" }));
    fireEvent.change(screen.getByLabelText("YouTube or Vimeo link"), { target: { value: "https://youtu.be/dQw4w9WgXcQ" } });
    fireEvent.click(screen.getByRole("button", { name: "Use link" }));
    expect(onChange).toHaveBeenCalledWith("card:idea", expect.objectContaining({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", muted: true, autoplay: false }));
  });
  it("forces mute when enabling autoplay and can restore the picture", async () => {
    const onChange = vi.fn();
    const video = showcaseVideoSchema.parse({ url: "https://youtu.be/dQw4w9WgXcQ", muted: false });
    render(<ShowcaseVideoContext.Provider value={{ videos: { "section:hero": video }, projectId: "p", onChange }}><ShowcaseVideoSurface anchor="section:hero"><img alt="Existing picture" /></ShowcaseVideoSurface></ShowcaseVideoContext.Provider>);
    expect(await screen.findByTestId("video-player")).toHaveAttribute("data-autoplay", "false");
    fireEvent.click(screen.getByRole("button", { name: "Edit video" }));
    fireEvent.click(screen.getByRole("switch", { name: "Autoplay (muted)" }));
    expect(onChange).toHaveBeenCalledWith("section:hero", { ...video, autoplay: true, muted: true });
    fireEvent.click(screen.getByRole("button", { name: "Restore picture" }));
    expect(onChange).toHaveBeenCalledWith("section:hero", null);
  });
});
