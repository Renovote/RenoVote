import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderApp } from "./renderApp";

async function renderAuthenticatedRoute(route: string) {
  await renderApp({ route });
  await screen.findByTestId("button-sidebar-toggle");
  await waitFor(() => expect(screen.getByTestId('select-project')).toBeInTheDocument());
}

describe("App route smoke tests", () => {
  test("renders public home with featured projects when unauthenticated", async () => {
    await renderApp({ route: "/", authenticated: false });

    expect((await screen.findAllByText("Historic Loft Kitchen")).length).toBeGreaterThan(0);
  });

  test("renders login page form", async () => {
    await renderApp({ route: "/login", authenticated: false });

    expect(await screen.findByText("Welcome Back")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  test("redirects unauthenticated protected routes to login", async () => {
    await renderApp({ route: "/budget", authenticated: false });

    await waitFor(() => expect(window.location.pathname).toBe("/login"));
    expect(window.location.search).toContain("redirect=%2Fbudget");
  });

  describe("logged-out visitors get real error pages", () => {
    test.each(["/this-page-does-not-exist", "/showcase", "/tasks/extra/segments", "/favicon.ico"])("shows a 404 for %s instead of sending them to sign in", async route => {
      await renderApp({ route, authenticated: false });

      expect(await screen.findByRole("heading", { name: "We couldn't find that page" })).toBeInTheDocument();
      expect(window.location.pathname).toBe(route);
      expect(screen.getByRole("button", { name: "Go to the home page" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    });

    test("still sends a known protected page to sign in, and tolerates a trailing slash", async () => {
      await renderApp({ route: "/budget/", authenticated: false });

      await waitFor(() => expect(window.location.pathname).toBe("/login"));
      expect(window.location.search).toContain("redirect=");
    });

    test("keeps the private editing view of a showcase behind sign-in", async () => {
      await renderApp({ route: "/showcase/proj-heritage-kitchen?preview=1", authenticated: false });

      await waitFor(() => expect(window.location.pathname).toBe("/login"));
    });

    test("tells someone with a dead showcase link so, instead of showing placeholder content", async () => {
      await renderApp({ route: "/showcase/no-such-project", authenticated: false });

      expect(await screen.findByRole("heading", { name: "This showcase isn't available" })).toBeInTheDocument();
      expect(screen.queryByText("A home in the making")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Go to the home page" })).toBeInTheDocument();
    });

    test("still renders a real public showcase", async () => {
      await renderApp({ route: "/showcase/proj-heritage-kitchen", authenticated: false });

      expect((await screen.findAllByText("Historic Loft Kitchen")).length).toBeGreaterThan(0);
      expect(screen.queryByRole("heading", { name: "This showcase isn't available" })).not.toBeInTheDocument();
    });
  });

  test("renders invitation acceptance details", async () => {
    await renderApp({ route: "/accept-invitation?token=invite-token-001", authenticated: false });

    expect(await screen.findByText("Accept Project Invitation")).toBeInTheDocument();
    expect((await screen.findAllByText(/Historic Loft Kitchen/)).length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue("viewer@example.com")).toBeInTheDocument();
  });

  test.each(["/overview", "/dashboard"])("redirects retired %s to interactive Showcase", async route => {
    await renderAuthenticatedRoute(route);
    await waitFor(() => expect(window.location.pathname).toBe("/public-preview"));
    expect(await screen.findByRole("button", { name: "Edit showcase" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Section properties" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Journal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Overview" })).not.toBeInTheDocument();
  });

  test("renders projects list", async () => {
    await renderAuthenticatedRoute("/projects");

    expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
    expect(await screen.findByTestId("card-project-proj-heritage-kitchen")).toHaveTextContent("Historic Loft Kitchen");
    expect(await screen.findByRole("img", { name: "Historic Loft Kitchen" })).toHaveAttribute("src", expect.stringContaining("project-feature-image.webp"));
    expect(await screen.findByTestId("card-project-proj-heritage-refresh")).toHaveTextContent("Loft Lighting Refresh");
  });

  test("edits project settings directly on the project card", async () => {
    await renderAuthenticatedRoute("/projects");
    const card = await screen.findByTestId("card-project-proj-heritage-kitchen");
    expect(within(card).queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Change project name" }));
    expect(within(card).getByLabelText("Project name")).toHaveValue("Historic Loft Kitchen");
    fireEvent.change(within(card).getByLabelText("Project name"), { target: { value: "Unsaved change" } });
    fireEvent.click(within(card).getByRole("button", { name: "Cancel" }));
    expect(within(card).getByRole("button", { name: "Change project name" })).toHaveTextContent("Historic Loft Kitchen");
    fireEvent.click(within(card).getByRole("button", { name: "Add link" }));
    expect(screen.getByLabelText("Image or video link")).toBeInTheDocument();
  });

  test("redirects the retired phases route to projects", async () => {
    await renderAuthenticatedRoute("/phases");
    await waitFor(() => expect(window.location.pathname).toBe("/projects"));
  });

  test("manages phases directly on the project card", async () => {
    await renderAuthenticatedRoute("/projects");
    const card = await screen.findByTestId("card-project-proj-heritage-kitchen");
    expect(await within(card).findByText("Planning & Design")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /add phase/i })).toBeInTheDocument();
  });

  test("renders tasks board", async () => {
    await renderAuthenticatedRoute("/tasks");

    expect(await screen.findByTestId("text-page-title")).toHaveTextContent("Tasks");
    expect(await screen.findByText("Measure and Draft Layout")).toBeInTheDocument();
  });

  test("renders ideas gallery with filters", async () => {
    await renderAuthenticatedRoute("/ideas");

    expect(await screen.findByRole("heading", { name: "Renovation Ideas" })).toBeInTheDocument();
    expect(await screen.findByText("Oak Cabinetry with Brass Rails")).toBeInTheDocument();
    expect(await screen.findByTestId("select-filter-phase")).toBeInTheDocument();
    expect((await screen.findAllByTestId(/^card-idea-/))[0]).toHaveClass("showcase-timeline-card");
    expect((await screen.findAllByTestId(/^card-idea-/))[0]).toHaveAttribute("data-card-size", "auto");
    expect(screen.queryByRole("group", { name: "Idea card size" })).not.toBeInTheDocument();
  });

  test("uses the shared idea card in task management with scoring and inline editing", async () => {
    await renderAuthenticatedRoute("/tasks");
    fireEvent.click(await screen.findByTestId("button-view-ideas-task-finishes"));
    const dialog = await screen.findByTestId("dialog-task-ideas");
    const cards = await within(dialog).findAllByTestId(/^card-idea-/);
    const approvedCard = cards.find((card) => card.textContent?.includes("Oak Cabinetry with Brass Rails"))!;
    expect(approvedCard).toHaveClass("showcase-timeline-card");
    expect(approvedCard).toHaveAttribute("data-card-size", "auto");
    expect(within(approvedCard).getByRole("img", { name: "Oak Cabinetry with Brass Rails" })).toBeInTheDocument();
    // Scoring stays open on an approved idea; a decision, not a status, closes a choice.
    expect(within(approvedCard).getByTestId("button-score")).toBeEnabled();
    expect(within(approvedCard).queryByText("Voting closed")).not.toBeInTheDocument();
    expect(within(approvedCard).getByTestId("text-score-count")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: "Detach from task" })).toHaveLength(cards.length);
    // Ideas join a task through a decision, so there is no way to assign one here, only to go and decide.
    expect(within(dialog).queryByTestId("button-show-add-ideas")).not.toBeInTheDocument();
    fireEvent.click(within(approvedCard).getByRole("button", { name: "Change idea title" }));
    expect(within(approvedCard).getByLabelText("Idea title")).toHaveValue("Oak Cabinetry with Brass Rails");
    fireEvent.click(within(approvedCard).getByRole("button", { name: "Cancel" }));
    // The status is worked out from decisions, so it is shown, not edited.
    expect(within(approvedCard).queryByTestId("select-edit-idea-status")).not.toBeInTheDocument();
    expect(within(approvedCard).getByText("Approved")).toBeInTheDocument();
    expect(within(approvedCard).getByRole("region", { name: "Idea items" })).toBeInTheDocument();
    expect(within(approvedCard).getByRole("button", { name: "Add item" })).toBeInTheDocument();
  });

  test("edits task text in place while preserving idea counts and photo controls", async () => {
    await renderAuthenticatedRoute("/tasks");
    const card = await screen.findByTestId("card-task-task-finishes");
    expect(within(card).queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Change task name" }));
    const name = within(card).getByLabelText("Task name");
    expect(name).toHaveValue("Select Finish Materials");
    fireEvent.keyDown(name, { key: "Escape" });
    expect(within(card).queryByLabelText("Task name")).not.toBeInTheDocument();
    expect(within(card).getByTestId("button-view-ideas-task-finishes")).toBeInTheDocument();
    expect(within(card).getByRole("region", { name: "Task photos" })).toBeInTheDocument();
    expect(within(card).getByTestId("button-delete-task-task-finishes").parentElement).toHaveClass("absolute", "top-3", "right-3");
  });

  test("renders vendors directory", async () => {
    await renderAuthenticatedRoute("/vendors");

    expect(await screen.findByRole("heading", { name: "Vendors" })).toBeInTheDocument();
    expect(await screen.findByText("ClearSite Demolition")).toBeInTheDocument();
    const vendorList = screen.getByTestId("vendor-card-list");
    expect(vendorList).toHaveClass("flex", "flex-wrap", "gap-4");
    vendorList.querySelectorAll('[data-testid^="card-vendor-"]').forEach((card) => {
      expect(card).toHaveClass("grow", "basis-full", "md:basis-[calc((100%_-_1rem)/2)]", "lg:basis-[calc((100%_-_2rem)/3)]");
      expect(card).not.toHaveClass("h-full");
    });
  });

  test("renders budget overview", async () => {
    await renderAuthenticatedRoute("/budget");

    expect(await screen.findByRole("heading", { name: "Budget" })).toBeInTheDocument();
    expect(await screen.findByTestId("card-overview-budget")).toBeInTheDocument();
    expect(await screen.findByTestId("costs-accordion")).toBeInTheDocument();
  });

  test("renders profile summary", async () => {
    await renderAuthenticatedRoute("/profile");

    expect(await screen.findByTestId("text-user-name")).toHaveTextContent("Avery Stone");
    expect(await screen.findByTestId("text-address-name-addr-heritage-loft")).toHaveTextContent("Heritage Loft");
  });

  test("renders user management roster", async () => {
    await renderAuthenticatedRoute("/user-management");

    expect(await screen.findByRole("heading", { name: "User Management" })).toBeInTheDocument();
    expect(await screen.findByText("Jordan Lee")).toBeInTheDocument();
  });

  test("renders floorplan rooms", async () => {
    await renderAuthenticatedRoute("/floorplan");

    expect(await screen.findByRole("heading", { name: "Interactive Floorplan" })).toBeInTheDocument();
    expect(await screen.findByTestId("room-item-room-kitchen-island")).toBeInTheDocument();
  });

  test("renders public preview overlay", async () => {
    await renderAuthenticatedRoute("/public-preview");

    expect((await screen.findAllByText("Historic Loft Kitchen")).length).toBeGreaterThan(0);
  });

  test.each([false, true])("renders public showcase without admin idea controls (authenticated=%s)", async (authenticated) => {
    await renderApp({ route: "/showcase/proj-heritage-kitchen", authenticated });
    expect(window.location.pathname).toBe("/showcase/proj-heritage-kitchen");
    expect((await screen.findAllByText("Historic Loft Kitchen")).length).toBeGreaterThan(0);
    expect(await screen.findByRole("heading", { name: "Explore by Room" })).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^button-edit-idea-/)).toHaveLength(0);
    expect(screen.queryAllByTestId(/^button-delete-idea-/)).toHaveLength(0);
    expect(screen.queryAllByTestId(/^button-manage-task-/)).toHaveLength(0);
  });

  test("renders the showcase route in owner preview mode", async () => {
    await renderApp({
      route: "/showcase/proj-heritage-kitchen?preview=1",
      authenticated: true,
    });

    expect((await screen.findAllByText("Historic Loft Kitchen")).length).toBeGreaterThan(0);
  });

  test("renders not found page for unknown route", async () => {
    await renderAuthenticatedRoute("/unknown-route" );

    expect(await screen.findByText("We couldn't find that page")).toBeInTheDocument();
    expect(screen.queryByText(/unknown-route/)).not.toBeInTheDocument();
  });
});
