import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { BeforeAfterGallery } from "../../client/src/components/BeforeAfterGallery";

describe("BeforeAfterGallery", () => {
  test("shows a starting photo followed by single task results without requiring pairs", () => {
    render(<BeforeAfterGallery progressPhotos={[
      { id: "start", title: "Original room", type: "Start", url: "/start.png" },
      { id: "demo", title: "Demolition", type: "Progress", url: "/demo.png" },
      { id: "finish", title: "Appliances", type: "Finish", url: "/finish.png" },
    ]} />);
    expect(screen.getByRole("region", { name: "Renovation progress gallery" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Original room, Start" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Demolition, Progress" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Appliances, Finish" })).toBeInTheDocument();
    expect(screen.queryByText("Before")).not.toBeInTheDocument();
    expect(screen.queryByText("After")).not.toBeInTheDocument();
  });
  test("shows task context and expands a photo on click", () => {
    render(<BeforeAfterGallery pairs={[{
      id: "task-kitchen",
      title: "Kitchen demolition",
      phaseName: "Demo & Prep",
      beforeUrls: ["/before.png"],
      afterUrls: ["/after.png"],
    }]} />);

    const before = screen.getByRole("button", { name: "Kitchen demolition, Before" });
    const after = screen.getByRole("button", { name: "Kitchen demolition, After" });
    expect(before).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Demo & Prep")).toBeInTheDocument();

    fireEvent.click(after);

    expect(screen.getAllByRole("button", { name: "Kitchen demolition, After" }).some((button) => button.getAttribute("aria-pressed") === "true")).toBe(true);
  });

  test("only pauses autoplay while the active photo is hovered", () => {
    vi.useFakeTimers();
    render(<BeforeAfterGallery pairs={[{
      id: "task-kitchen",
      title: "Kitchen demolition",
      beforeUrls: ["/before.png"],
      afterUrls: ["/after.png"],
    }]} />);

    const after = screen.getByRole("button", { name: "Kitchen demolition, After" });
    expect(within(after).getByText("After")).toHaveClass("-rotate-90");

    fireEvent.mouseEnter(after);
    act(() => vi.advanceTimersByTime(5_000));
    const activeAfter = screen.getAllByRole("button", { name: "Kitchen demolition, After" }).find((button) => button.getAttribute("aria-pressed") === "true");
    expect(activeAfter).toBeDefined();

    fireEvent.mouseEnter(activeAfter!);
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getAllByRole("button", { name: "Kitchen demolition, After" }).some((button) => button.getAttribute("aria-pressed") === "true")).toBe(true);
    vi.useRealTimers();
  });
});
