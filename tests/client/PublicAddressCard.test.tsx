import { render, screen, fireEvent } from "@testing-library/react";
import { expect, test } from "vitest";
import { PublicAddressCard } from "../../client/src/components/PublicAddressCard";

test("switches project imagery, copy and showcase destination together", () => {
  render(<PublicAddressCard address={{ id: "place", name: "Heritage Loft", street: null, city: "Portland", state: "OR", zipCode: null, country: null, projects: [
    { id: "kitchen", name: "Kitchen", description: "Oak cabinets", imageUrl: null, highlights: [{ key: "tasks", label: "Tasks", value: "4" }] },
    { id: "garden", name: "Garden", description: "Outdoor living", imageUrl: null, highlights: [] },
  ] }} />);
  expect(screen.getByText("Tasks")).toBeInTheDocument();
  expect(screen.getByText("4")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore project" })).toHaveAttribute("href", "/showcase/kitchen");
  fireEvent.click(screen.getByRole("button", { name: "Next project" }));
  expect(screen.getByText("Outdoor living")).toBeInTheDocument();
  expect(screen.queryByText("Oak cabinets")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore project" })).toHaveAttribute("href", "/showcase/garden");
});
