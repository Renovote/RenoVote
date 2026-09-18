import { screen, waitFor } from "@testing-library/react";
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
    expect(await screen.findByRole("img", { name: "Historic Loft Kitchen" })).toHaveAttribute("src", expect.stringContaining("project-feature-image.png"));
    expect(await screen.findByTestId("card-project-proj-heritage-refresh")).toHaveTextContent("Loft Lighting Refresh");
  });

  test("renders phases grid", async () => {
    await renderAuthenticatedRoute("/phases");

    expect(await screen.findByTestId("text-page-title")).toHaveTextContent("Phases");
    expect(await screen.findByText("Planning & Design")).toBeInTheDocument();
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

    expect(await screen.findByRole("heading", { name: "Budget Analysis" })).toBeInTheDocument();
    expect(await screen.findByTestId("button-budget-open-ledger-phase-planning")).toBeInTheDocument();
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

  test("renders landing showcase for published project", async () => {
    await renderApp({ route: "/showcase/proj-heritage-kitchen", authenticated: false });
    expect(window.location.pathname).toBe("/showcase/proj-heritage-kitchen");
    expect((await screen.findAllByText("Historic Loft Kitchen")).length).toBeGreaterThan(0);
    expect(await screen.findByRole("heading", { name: "Explore by Room" })).toBeInTheDocument();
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

    expect(await screen.findByText("We couldn't find that view")).toBeInTheDocument();
  });
});
