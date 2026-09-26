import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { renderApp } from "./renderApp";

vi.mock("@/lib/testFixtures", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/testFixtures")>();
  return {
    ...actual,
    handleTestRequest: (request: Parameters<typeof actual.handleTestRequest>[0]) => {
      if (request.method === "GET" && request.url.pathname === "/api/projects") {
        return new Response(JSON.stringify([]), { headers: { "Content-Type": "application/json" } });
      }
      return actual.handleTestRequest(request);
    },
  };
});

describe("Project requirement", () => {
  test.each([
    "/ideas", "/tasks", "/vendors", "/budget", "/floorplan",
    "/public-preview", "/user-management", "/projects",
  ])("%s offers the shared prompt and opens project creation", async (route) => {
    await renderApp({ route });
    const { queryClient } = await import("@/lib/queryClient");
    await waitFor(() => {
      const addressProjects = queryClient.getQueryCache().findAll().find(query =>
        String(query.queryKey[0]).startsWith("/api/projects?addressId="),
      );
      expect(addressProjects?.state.status).toBe("success");
      expect(queryClient.isFetching()).toBe(0);
    });
    const page = await screen.findByTestId("project-required-page");
    const state = within(page).getByTestId("project-required-state");
    expect(page.children).toHaveLength(1);
    expect(state.parentElement).toBe(page);
    expect(within(screen.getByRole("main")).getAllByRole("heading")).toHaveLength(1);
    expect(within(state).getByRole("heading", { name: "Create a project to get started" })).toBeInTheDocument();
    fireEvent.click(within(state).getByRole("button", { name: "Create Your First Project" }));
    const dialog = await screen.findByRole("dialog", { name: "Create New Project" });
    expect(within(dialog).getByLabelText("Project Name")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/featured image/i)).not.toBeInTheDocument();
  });

  test("waits for loading to finish before offering creation", async () => {
    const { ProjectRequiredState } = await import("@/components/ProjectRequiredState");
    render(<ProjectRequiredState isLoading />);
    expect(screen.getByRole("status", { name: "Loading projects" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

  });
});
