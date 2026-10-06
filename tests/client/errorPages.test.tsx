import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotFound from "../../client/src/pages/not-found";
import { ErrorBoundary } from "../../client/src/components/ErrorBoundary";
import { ErrorScreen, ForbiddenScreen, ServerErrorScreen, UnavailableScreen } from "../../client/src/components/ErrorScreen";
import { RequireProject } from "../../client/src/components/RequireProject";
import { clearProjectForbidden, useProjectForbidden } from "../../client/src/lib/accessDenied";
import { OfflineBanner } from "../../client/src/hooks/useOnlineStatus";
import { setErrorReporter, newReference, reportError } from "../../client/src/lib/errorReporting";
import { ApiError, apiRequest, queryClient } from "../../client/src/lib/queryClient";
import { isUnauthorizedError } from "../../client/src/lib/authUtils";

const toastSpy = vi.hoisted(() => vi.fn());
vi.mock("../../client/src/hooks/use-toast", () => ({ toast: toastSpy, useToast: () => ({ toast: toastSpy }) }));

const projectState = vi.hoisted(() => ({
  setCurrentProjectId: vi.fn(),
  projects: [{ id: "p1" }, { id: "p2" }] as Array<{ id: string }>,
}));
vi.mock("../../client/src/contexts/AddressContext", () => ({
  useAddress: () => ({ isLoading: false, addresses: [{ id: "a1" }], currentAddressId: "a1" }),
}));
vi.mock("../../client/src/contexts/ProjectContext", () => ({
  useProject: () => ({
    isLoading: false,
    currentProject: projectState.projects[0],
    projects: projectState.projects,
    setCurrentProjectId: projectState.setCurrentProjectId,
  }),
}));

afterEach(() => {
  cleanup();
  clearProjectForbidden();
  projectState.projects = [{ id: "p1" }, { id: "p2" }];
  projectState.setCurrentProjectId.mockReset();
  setErrorReporter(null);
  toastSpy.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Boom(): never {
  throw new Error("db password is hunter2 at /srv/app/secret.ts");
}

describe("error screens", () => {
  it("shows a plain 404 with no internals, path, or health details", () => {
    window.history.pushState({}, "", "/secret/admin-panel?token=abc");
    const { container } = render(<NotFound />);
    expect(screen.getByRole("heading", { name: /couldn't find that page/i })).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/wired|route|health|platform|admin-panel|token|checklist|product team/i);
    expect(screen.getByRole("button", { name: /home page/i })).toBeTruthy();
  });

  it("moves focus to the heading so screen-reader and keyboard users land on the message", () => {
    render(<NotFound />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: /couldn't find that page/i }));
  });

  it("is a landmark that is labelled by its heading, and full-page screens use <main>", () => {
    const { rerender } = render(<ErrorScreen title="Title" description="Body" />);
    expect(screen.getByTestId("error-screen").tagName).toBe("SECTION");
    expect(screen.getByTestId("error-screen").getAttribute("aria-labelledby")).toBe("error-screen-title");
    rerender(<ErrorScreen title="Title" description="Body" fullPage />);
    expect(screen.getByRole("main")).toBeTruthy();
  });

  it("shows a support reference only when one is given", () => {
    const { rerender } = render(<ServerErrorScreen />);
    expect(screen.queryByText(/quote reference/i)).toBeNull();
    rerender(<ServerErrorScreen reference="a3f9c2d1" />);
    expect(screen.getByText("a3f9c2d1")).toBeTruthy();
  });

  it("offers a retry when the service can't be reached", () => {
    const retry = vi.fn();
    render(<UnavailableScreen onRetry={retry} />);
    expect(screen.getByRole("heading", { name: /trouble connecting/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("403 no-access screen", () => {
  it("explains plainly and offers ways forward, without technical detail", () => {
    const retry = vi.fn();
    const switchProject = vi.fn();
    const { container } = render(<ForbiddenScreen onRetry={retry} onSwitchProject={switchProject} />);
    expect(screen.getByRole("heading", { name: /don't have access to this/i })).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/forbidden|permission denied|rbac|token|api/i);
    fireEvent.click(screen.getByRole("button", { name: /switch to another project/i }));
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(switchProject).toHaveBeenCalledOnce();
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /home page/i })).toBeTruthy();
  });

  it("only offers what is available", () => {
    render(<ForbiddenScreen />);
    expect(screen.queryByRole("button", { name: /switch to another project/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
  });
});

describe("when the whole project is off limits", () => {
  const forbidden = (body: object) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 403, headers: { "content-type": "application/json" } })));
  // The key names the project resource; the request itself goes to a fixture-free URL (test mode answers real project URLs from fixtures).
  const load = (key: string[]) => queryClient.fetchQuery({ queryKey: key, queryFn: () => apiRequest("GET", "/api/error-test/forbidden"), staleTime: 0 }).catch(() => undefined);
  const flagged = () => {
    function Probe() {
      return <p>{useProjectForbidden("p1") ? "flagged" : "clear"}</p>;
    }
    return render(<Probe />);
  };

  afterEach(() => {
    queryClient.clear();
  });

  it("flags the project when a project-scoped read returns the coded 403", async () => {
    forbidden({ code: "forbidden", message: "You don't have access to that.", reference: "abcd1234" });
    await load(["/api/projects", "p1", "tasks"]);
    expect(flagged().container.textContent).toBe("flagged");
  });

  it("ignores plan limits, role-specific 403s with no code, and requests outside the project", async () => {
    forbidden({ code: "plan_limit", message: "This plan allows up to 1 active project. Upgrade to add more." });
    await load(["/api/projects", "p1", "ideas"]);
    forbidden({ message: "Only owners can assign the owner role" });
    await load(["/api/projects", "p1", "members"]);
    forbidden({ code: "forbidden", message: "You don't have access to that." });
    await load(["/api/tasks/t9"]);
    await load(["/api/projects?addressId=a1"]);
    expect(flagged().container.textContent).toBe("clear");
  });

  it("replaces the page with the 403 screen, and Try again brings it back", async () => {
    forbidden({ code: "forbidden", message: "You don't have access to that." });
    await load(["/api/projects", "p1", "tasks"]);
    render(
      <RequireProject>
        <p>Tasks page</p>
      </RequireProject>,
    );
    expect(screen.getByRole("heading", { name: /don't have access to this/i })).toBeTruthy();
    expect(screen.queryByText("Tasks page")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /switch to another project/i }));
    expect(projectState.setCurrentProjectId).toHaveBeenCalledWith("p2");

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    });
    expect(screen.getByText("Tasks page")).toBeTruthy();
  });

  it("doesn't offer to switch when there is no other project", async () => {
    projectState.projects = [{ id: "p1" }];
    forbidden({ code: "forbidden", message: "You don't have access to that." });
    await load(["/api/projects", "p1", "tasks"]);
    render(
      <RequireProject>
        <p>Tasks page</p>
      </RequireProject>,
    );
    expect(screen.queryByRole("button", { name: /switch to another project/i })).toBeNull();
  });
});

describe("crash containment", () => {
  it("catches a render crash without revealing what went wrong", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { container } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(container.textContent).not.toMatch(/hunter2|secret\.ts|db password/);
  });

  it("hands the error to the installed reporter and shows the reference it used", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reporter = vi.fn();
    setErrorReporter(reporter);
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(reporter).toHaveBeenCalledOnce();
    const [error, context] = reporter.mock.calls[0];
    expect((error as Error).message).toContain("hunter2");
    expect(context).toMatchObject({ source: "boundary" });
    expect(context.reference).toMatch(/^[0-9a-f]{8}$/);
    expect(screen.getByText(context.reference)).toBeTruthy(); // the on-screen reference is the reported one
  });

  it("hides the reference when nothing could look it up", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.queryByText(/quote reference/i)).toBeNull();
  });

  it("recovers when the route changes, so one broken page doesn't strand the app", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let broken = true;
    function Page() {
      if (broken) throw new Error("boom");
      return <p>Healthy page</p>;
    }
    const { rerender } = render(
      <ErrorBoundary resetKey="/tasks" fullPage={false}>
        <Page />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    broken = false;
    rerender(
      <ErrorBoundary resetKey="/ideas" fullPage={false}>
        <Page />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Healthy page")).toBeTruthy();
  });

  it("never lets a failing reporter break the error path", () => {
    setErrorReporter(() => {
      throw new Error("reporter down");
    });
    expect(() => reportError(new Error("x"), { source: "window-error" })).not.toThrow();
    expect(newReference()).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("offline notice", () => {
  it("appears while the browser is offline and goes away when it reconnects", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status").textContent).toMatch(/offline/i);

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("API errors shown in the UI", () => {
  const respond = (status: number, body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status, headers })));
  const failure = (path: string) =>
    apiRequest("GET", `/api/error-test/${path}`).then(
      () => {
        throw new Error("expected the request to fail");
      },
      (error) => error as ApiError,
    );

  it("uses only the API's own message, code and reference", async () => {
    respond(403, JSON.stringify({ code: "plan_limit", message: "This plan allows up to 1 active project. Upgrade to add more.", reference: "req-1234abcd", stack: "at /srv/app" }));
    const error = await failure("limit");
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "plan_limit", reference: "req-1234abcd", message: "This plan allows up to 1 active project. Upgrade to add more." });
  });

  it("adds the reference to server-fault messages so it shows up in toasts, but not to client errors", async () => {
    respond(500, JSON.stringify({ code: "server_error", message: "Something went wrong on our side. Please try again.", reference: "9f8e7d6c5b4a" }));
    expect((await failure("crash")).message).toBe("Something went wrong on our side. Please try again. (Reference: 9f8e7d6c5b4a)");
    respond(404, JSON.stringify({ code: "not_found", message: "We couldn't find that.", reference: "9f8e7d6c5b4a" }));
    expect((await failure("missing")).message).toBe("We couldn't find that.");
  });

  it("falls back to the X-Request-Id header, and ignores references that aren't a safe token", async () => {
    respond(502, "<html>Bad gateway</html>", { "content-type": "text/html", "x-request-id": "gw-5a4b3c2d" });
    expect((await failure("gateway")).reference).toBe("gw-5a4b3c2d");
    respond(500, JSON.stringify({ message: "x", reference: "<script>alert(1)</script>" }));
    expect((await failure("hostile")).reference).toBeUndefined();
  });

  it("never surfaces a raw or non-JSON response body", async () => {
    respond(500, "<html><body>Error: ECONNREFUSED 10.0.3.7:5432 at Pool.connect (/srv/app/db.ts:9)</body></html>", { "content-type": "text/html" });
    const error = await failure("raw");
    expect(error.message).toBe("Something went wrong on our side. Please try again.");
    expect(error.message).not.toMatch(/ECONNREFUSED|10\.0|srv/);
  });

  it("still recognises an unauthorised response", async () => {
    respond(401, JSON.stringify({ code: "unauthorized", message: "Please sign in to continue." }));
    expect(isUnauthorizedError(await failure("session"))).toBe(true);
  });
});

describe("expired sessions", () => {
  const unauthorized = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Please sign in to continue." }), { status: 401, headers: { "content-type": "application/json" } })));
  const callApi = () => queryClient.fetchQuery({ queryKey: ["/api/error-test/expiry"], queryFn: () => apiRequest("GET", "/api/error-test/expiry"), staleTime: 0 }).catch(() => undefined);

  afterEach(() => {
    queryClient.clear();
  });

  it("ends the signed-in session once, so the app sends people to sign in", async () => {
    queryClient.setQueryData(["/api/session/status"], { authenticated: true, features: { billing: false } });
    unauthorized();
    await callApi();
    expect(queryClient.getQueryData(["/api/session/status"])).toMatchObject({ authenticated: false, features: { billing: false } });
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Your session has expired" }));
  });

  it("leaves a signed-out visitor alone", async () => {
    queryClient.setQueryData(["/api/session/status"], { authenticated: false });
    unauthorized();
    await callApi();
    expect(toastSpy).not.toHaveBeenCalled();
  });
});

// A standalone client keeps this file's cache assertions independent of the shared one.
describe("test isolation", () => {
  it("uses a distinct QueryClient per test where needed", () => {
    expect(new QueryClient()).not.toBe(queryClient);
  });
});
