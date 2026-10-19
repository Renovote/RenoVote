import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RoomList } from "@/components/floorplan/RoomList";

describe("RoomList", () => {
  it("names its icon-only buttons after the room they act on", () => {
    const rooms = [{ id: "r1", name: "Kitchen", color: "#3b82f6" }] as never;
    render(<RoomList rooms={rooms} onEdit={() => {}} onDelete={() => {}} />);
    expect(screen.getByRole("button", { name: "Edit Kitchen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Kitchen" })).toBeTruthy();
  });
});
