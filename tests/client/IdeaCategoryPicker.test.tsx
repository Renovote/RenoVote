import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { IdeaCategoryPicker } from "@/components/IdeaCategoryPicker";

const { request, invalidate, categories } = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn(),
  categories: { value: [] as Array<{ id: string; name: string }> },
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, queryClient: { invalidateQueries: invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: categories.value }),
}));

beforeEach(() => {
  categories.value = [
    { id: "tile", name: "Backsplash tile" },
    { id: "paint", name: "Paint" },
  ];
  request.mockReset().mockResolvedValue(new Response(JSON.stringify({ id: "new", name: "Lighting" })));
  invalidate.mockClear();
});

function setup(categoryIds: string[] = []) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IdeaCategoryPicker ideaId="idea" projectId="project" categoryIds={categoryIds} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test("shows how many categories the idea is in", () => {
  setup(["tile", "paint"]);
  expect(screen.getByTestId("button-categories-idea")).toHaveTextContent("Categories (2)");
});

test("adds a category to the idea and keeps the ones it already had", async () => {
  const user = setup(["tile"]);
  await user.click(screen.getByTestId("button-categories-idea"));
  await user.click(screen.getByRole("checkbox", { name: "Paint" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PUT", "/api/ideas/idea/categories", { categoryIds: ["tile", "paint"] }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/projects", "project", "ideas"] });
});

test("removes just the unchecked category", async () => {
  const user = setup(["tile", "paint"]);
  await user.click(screen.getByTestId("button-categories-idea"));
  await user.click(screen.getByRole("checkbox", { name: "Backsplash tile" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PUT", "/api/ideas/idea/categories", { categoryIds: ["paint"] }));
});

test("creates a new category and puts the idea in it", async () => {
  const user = setup(["tile"]);
  await user.click(screen.getByTestId("button-categories-idea"));
  await user.type(screen.getByLabelText("New category name"), "Lighting");
  await user.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("POST", "/api/projects/project/categories", { name: "Lighting" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("PUT", "/api/ideas/idea/categories", { categoryIds: ["tile", "new"] }));
});

test("does not submit a blank category name", async () => {
  const user = setup();
  await user.click(screen.getByTestId("button-categories-idea"));
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
});

test("explains when the project has no categories yet", async () => {
  categories.value = [];
  const user = setup();
  await user.click(screen.getByTestId("button-categories-idea"));
  expect(screen.getByText(/No categories yet/)).toBeInTheDocument();
});
