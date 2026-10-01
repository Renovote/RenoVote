import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShowcaseNotes } from "@/components/ShowcaseNotes";
import type { ShowcaseNote } from "@contracts/showcase";

const note: ShowcaseNote = { id: "note-1", anchor: "photo:task-1", text: "Original tiles, carefully restored", isPublic: true, style: "butter", attachment: "pin", font: "handwritten", size: "medium", x: 50, y: 20 };

describe("showcase notes", () => {
  it("attaches inside moving elements and resets visitor moves on remount", async () => {
    const content = <ShowcaseNotes notes={[note]}><div data-note-anchor="photo:task-1" style={{ transform: "translateX(30px)" }} /></ShowcaseNotes>;
    const view = render(content);
    const grip = await screen.findByRole("button", { name: "Move note" });
    const paper = screen.getByText(note.text).closest("[data-showcase-note]") as HTMLElement;
    expect(paper.parentElement).toHaveAttribute("data-note-anchor", note.anchor);
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    expect(paper.style.left).toBe("52%");
    view.unmount();
    render(content);
    await screen.findByRole("button", { name: "Move note" });
    expect(screen.getByText(note.text).closest("[data-showcase-note]")).toHaveStyle({ left: "50%" });
  });

  it("updates author drafts, clamps keyboard moves, and does not activate the attachment", async () => {
    const change = vi.fn();
    const activate = vi.fn();
    render(<ShowcaseNotes notes={[{ ...note, x: 100 }]} onChange={change}><button data-note-anchor="photo:task-1" onClick={activate}>Photo</button></ShowcaseNotes>);
    const grip = await screen.findByRole("button", { name: "Move note" });
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    expect(change).toHaveBeenCalledWith({ ...note, x: 100 });
    fireEvent.click(grip);
    expect(activate).not.toHaveBeenCalled();
  });

  it("hides missing attachments and restores session placement when they return", async () => {
    const view = render(<ShowcaseNotes notes={[note]}><div data-note-anchor="photo:task-1" /></ShowcaseNotes>);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Move note" }), { key: "ArrowDown" });
    view.rerender(<ShowcaseNotes notes={[note]}><div /></ShowcaseNotes>);
    await waitFor(() => expect(screen.queryByText(note.text)).not.toBeInTheDocument());
    view.rerender(<ShowcaseNotes notes={[note]}><div data-note-anchor="photo:task-1" /></ShowcaseNotes>);
    await screen.findByRole("button", { name: "Move note" });
    expect(screen.getByText(note.text).closest("[data-showcase-note]")).toHaveStyle({ top: "22%" });
  });
});
