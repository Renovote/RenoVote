import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ProjectCard } from "@/components/ProjectCard";
vi.mock("@/hooks/useShowcaseFeatures", () => ({ useShowcaseFeatures: () => ({ data: { showcaseVideo: true } }) }));

test("hides settings by default and explicitly enables them for admin", () => {
  const props = { project: { id: "p", name: "Kitchen", description: "Oak cabinets" }, href: "/public-preview", adminControls: <button>Edit project</button> };
  const explore = vi.fn();
  const { rerender } = render(<ProjectCard {...props} onExplore={explore} />);
  expect(screen.queryByRole("button", { name: "Edit project" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Explore project" }));
  expect(explore).toHaveBeenCalledOnce();
  rerender(<ProjectCard {...props} showAdminControls />);
  expect(screen.getByRole("button", { name: "Edit project" })).toBeInTheDocument();
  expect(screen.getByTestId("card-project-p")).toHaveClass("project-card", "public-address-card");
});

test("uses a placeholder if project imagery fails", () => {
  render(<ProjectCard project={{ id: "p", name: "Kitchen", imageUrl: "/broken.png" }} href="/showcase/p" />);
  fireEvent.error(screen.getByRole("img", { name: "Kitchen" }));
  expect(screen.getByText("A renovation story")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore project" })).toHaveAttribute("href", "/showcase/p");
});

test("saves only the field being edited and keeps a failed draft available to retry", async () => {
  const update = vi.fn().mockRejectedValueOnce(new Error("Save failed")).mockResolvedValue({});
  render(<ProjectCard project={{ id: "p", name: "Kitchen", description: "Oak cabinets" }} href="/public-preview" showAdminControls onUpdate={update} />);
  fireEvent.click(screen.getByRole("button", { name: "Change project name" }));
  fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "New kitchen" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
  expect(screen.getByLabelText("Project name")).toHaveValue("New kitchen");
  expect(update).toHaveBeenCalledWith({ name: "New kitchen" });
  fireEvent.keyDown(screen.getByLabelText("Project name"), { key: "Enter" });
  await waitFor(() => expect(screen.queryByLabelText("Project name")).not.toBeInTheDocument());
  expect(update).toHaveBeenCalledTimes(2);
});
