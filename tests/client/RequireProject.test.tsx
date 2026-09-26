import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { RequireProject } from "@/components/RequireProject";

const state = vi.hoisted(() => ({
  address: { isLoading: false, addresses: [{ id: "address" }], currentAddressId: "address" },
  project: {
    isLoading: false,
    projects: [] as { id: string }[],
    currentProject: undefined as { id: string } | undefined,
  },
}));

vi.mock("@/contexts/AddressContext", () => ({ useAddress: () => state.address }));
vi.mock("@/contexts/ProjectContext", () => ({ useProject: () => state.project }));
vi.mock("@/components/ProjectRequiredState", () => ({
  ProjectRequiredState: ({ isLoading }: { isLoading: boolean }) => <p>{isLoading ? "Loading" : "Create project"}</p>,
}));

beforeEach(() => {
  state.address.isLoading = false;
  state.project.isLoading = false;
  state.project.projects = [];
  state.project.currentProject = undefined;
});

test("keeps page content unmounted until a project exists", () => {
  const Page = vi.fn(() => <h1>Page content</h1>);
  const view = render(<RequireProject><Page /></RequireProject>);
  expect(screen.getByText("Create project")).toBeInTheDocument();
  expect(Page).not.toHaveBeenCalled();

  state.project.currentProject = { id: "project" };
  state.project.projects = [state.project.currentProject];
  view.rerender(<RequireProject><Page /></RequireProject>);
  expect(screen.getByRole("heading", { name: "Page content" })).toBeInTheDocument();
  expect(screen.queryByTestId("project-required-page")).not.toBeInTheDocument();
});

test.each(["address", "project", "selection"])("shows the same loading screen while %s settles", (pending) => {
  if (pending === "address") state.address.isLoading = true;
  if (pending === "project") state.project.isLoading = true;
  if (pending === "selection") state.project.projects = [{ id: "project" }];
  render(<RequireProject><h1>Page content</h1></RequireProject>);
  expect(screen.getByText("Loading")).toBeInTheDocument();
  expect(screen.queryByText("Create project")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
});
