import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelpEmbed } from "../../client/src/components/HelpEmbed";

const ORIGIN = "https://help.example.test";

const auth = vi.hoisted(() => ({
  features: { emailTemplates: false, billing: true, billingUrl: "", oauth: false, help: true, helpUrl: "https://help.example.test" } as Record<string, unknown>,
  user: { id: "u1", email: "ada@example.com", name: "Ada L", firstName: "Ada", lastName: "Lovelace" },
}));
vi.mock("../../client/src/hooks/useAuth", () => ({ useAuth: () => ({ features: auth.features, user: auth.user }) }));

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock("../../client/src/lib/queryClient", () => ({ apiRequest }));

const envelope = (extra: Record<string, unknown>) => ({ source: "renovote-help", version: 1, ...extra });

function frame(): HTMLIFrameElement {
  return screen.getByTitle("RenoVote help") as HTMLIFrameElement;
}

function fromFrame(data: unknown, origin = ORIGIN, source: Window | null = frame().contentWindow) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data, origin, source }));
  });
}

beforeEach(() => {
  apiRequest.mockReset();
  apiRequest.mockResolvedValue({ json: async () => ({ token: "signed-token" }) });
  auth.features = { emailTemplates: false, billing: true, billingUrl: "", oauth: false, help: true, helpUrl: ORIGIN };
  document.documentElement.classList.remove("dark");
});

afterEach(() => {
  cleanup();
});

async function openAndGetReady() {
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const post = vi.fn();
  Object.defineProperty(frame().contentWindow!, "postMessage", { value: post, configurable: true });
  fromFrame(envelope({ type: "ready" }));
  await vi.waitFor(() => expect(post).toHaveBeenCalled());
  return post;
}

describe("HelpEmbed", () => {
  it("renders nothing and requests nothing when help is off", () => {
    auth.features = { ...auth.features, help: false, helpUrl: undefined };
    const { container } = render(<HelpEmbed />);
    expect(container).toBeEmptyDOMElement();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("renders nothing when the URL is not a usable origin", () => {
    auth.features = { ...auth.features, helpUrl: "not a url" };
    const { container } = render(<HelpEmbed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("pins the launcher to the bottom-right with inline styles that the stylesheet cannot override", () => {
    render(<HelpEmbed />);
    const launcher = screen.getByRole("button", { name: "Help" });
    expect(launcher.style.position).toBe("fixed");
    expect(launcher.style.right).toBe("16px");
    expect(launcher.style.zIndex).toBe("45");
  });

  it("shows only the launcher on load and creates the frame on first open", () => {
    render(<HelpEmbed />);
    const launcher = screen.getByRole("button", { name: "Help" });
    expect(launcher).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTitle("RenoVote help")).toBeNull();
    expect(apiRequest).not.toHaveBeenCalled();

    fireEvent.click(launcher);
    expect(frame()).toHaveAttribute("src", `${ORIGIN}/embed/help?v=1&theme=light`);
    expect(screen.getByRole("button", { name: "Help", hidden: true })).toHaveAttribute("aria-expanded", "true");
  });

  it("answers ready with init, targeting only the help origin", async () => {
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    expect(apiRequest).toHaveBeenCalledWith("POST", "/api/help/token");
    expect(post).toHaveBeenCalledTimes(1);
    const [message, targetOrigin] = post.mock.calls[0];
    expect(targetOrigin).toBe(ORIGIN);
    expect(message).toMatchObject({
      source: "renovote-help", version: 1, type: "init", theme: "light", token: "signed-token",
      user: { email: "ada@example.com", name: "Ada Lovelace" },
    });
    expect(message.page).toBe(window.location.pathname);
    expect(message.page).not.toContain("?");
  });

  it("leaves the name out when the person never set one", async () => {
    const original = auth.user;
    auth.user = { id: "u2", email: "new@example.com", name: "User", firstName: "", lastName: "" } as typeof auth.user;
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    expect(post.mock.calls[0][0].user).toEqual({ email: "new@example.com" });
    auth.user = original;
  });

  it("runs the frame in a sandbox that allows only scripts, its own origin and forms", () => {
    render(<HelpEmbed />);
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    expect(frame()).toHaveAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
  });

  it("still answers ready when the token cannot be fetched", async () => {
    apiRequest.mockRejectedValue(new Error("offline"));
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    expect(post.mock.calls[0][0]).not.toHaveProperty("token");
  });

  it("answers a token request with a fresh token and nothing that resets the panel", async () => {
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    apiRequest.mockResolvedValue({ json: async () => ({ token: "fresh-token" }) });
    post.mockClear();
    apiRequest.mockClear();
    fromFrame(envelope({ type: "token-request" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(apiRequest).toHaveBeenCalledWith("POST", "/api/help/token");
    const [message, targetOrigin] = post.mock.calls[0];
    expect(targetOrigin).toBe(ORIGIN);
    expect(message).toEqual({ source: "renovote-help", version: 1, type: "token", token: "fresh-token" });
  });

  it("answers a token request without a token when none can be minted", async () => {
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    apiRequest.mockRejectedValue(new Error("offline"));
    post.mockClear();
    fromFrame(envelope({ type: "token-request" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0][0]).toEqual({ source: "renovote-help", version: 1, type: "token" });
  });

  it("ignores a token request from the wrong origin", async () => {
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    post.mockClear();
    apiRequest.mockClear();
    fromFrame(envelope({ type: "token-request" }), "https://evil.example.test");
    await act(async () => {});
    expect(post).not.toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("ignores messages from the wrong origin, the wrong window or the wrong version", async () => {
    render(<HelpEmbed />);
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    const post = vi.fn();
    Object.defineProperty(frame().contentWindow!, "postMessage", { value: post, configurable: true });
    fromFrame(envelope({ type: "ready" }), "https://evil.example.test");
    fromFrame(envelope({ type: "ready" }), ORIGIN, window);
    fromFrame({ source: "renovote-help", version: 2, type: "ready" });
    await act(async () => {});
    expect(post).not.toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("closes on close and returns focus to the launcher", async () => {
    render(<HelpEmbed />);
    await openAndGetReady();
    fromFrame(envelope({ type: "close" }));
    const launcher = screen.getByRole("button", { name: "Help" });
    expect(launcher).toHaveAttribute("aria-expanded", "false");
    expect(launcher).toHaveFocus();
  });

  it("closes on Escape", async () => {
    render(<HelpEmbed />);
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Help" })).toHaveAttribute("aria-expanded", "false");
  });

  it("opens links on the help origin in a new tab with noopener, and refuses others", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<HelpEmbed />);
    await openAndGetReady();
    fromFrame(envelope({ type: "open-link", href: `${ORIGIN}/docs/projects` }));
    expect(open).toHaveBeenCalledWith(`${ORIGIN}/docs/projects`, "_blank", "noopener,noreferrer");
    open.mockClear();
    fromFrame(envelope({ type: "open-link", href: "https://evil.example.test/" }));
    fromFrame(envelope({ type: "open-link", href: "javascript:alert(1)" }));
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("sizes the wrapper from resize messages, clamped", async () => {
    render(<HelpEmbed />);
    await openAndGetReady();
    const wrapper = frame().parentElement!;
    fromFrame(envelope({ type: "resize", height: 300 }));
    expect(wrapper.style.height).toBe("300px");
    fromFrame(envelope({ type: "resize", height: 99999 }));
    expect(Number.parseInt(wrapper.style.height, 10)).toBeLessThanOrEqual(640);
  });

  it("opens from the rv-help-open event, marks it handled, and carries the draft into init", async () => {
    render(<HelpEmbed />);
    const detail = { view: "contact", subject: "Broken page", body: "Details", handled: false };
    act(() => {
      window.dispatchEvent(new CustomEvent("rv-help-open", { detail }));
    });
    expect(detail.handled).toBe(true);
    const post = vi.fn();
    Object.defineProperty(frame().contentWindow!, "postMessage", { value: post, configurable: true });
    fromFrame(envelope({ type: "ready" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toMatchObject({ type: "init", view: "contact", draft: { subject: "Broken page", body: "Details" } });
  });

  it("opens the contact view when rv-help-open names no view", async () => {
    render(<HelpEmbed />);
    act(() => {
      window.dispatchEvent(new CustomEvent("rv-help-open", { detail: { handled: false } }));
    });
    const post = vi.fn();
    Object.defineProperty(frame().contentWindow!, "postMessage", { value: post, configurable: true });
    fromFrame(envelope({ type: "ready" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toMatchObject({ type: "init", view: "contact" });
  });

  it("sends open to a frame that is already showing, and a fresh init when it was closed", async () => {
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    post.mockClear();
    act(() => {
      window.dispatchEvent(new CustomEvent("rv-help-open", { detail: { view: "contact", handled: false } }));
    });
    expect(post).toHaveBeenCalledWith({ source: "renovote-help", version: 1, type: "open", view: "contact" }, ORIGIN);

    fromFrame(envelope({ type: "close" }));
    post.mockClear();
    apiRequest.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toMatchObject({ type: "init", token: "signed-token" });
  });

  it("tells a loaded frame when the theme changes", async () => {
    render(<HelpEmbed />);
    const post = await openAndGetReady();
    post.mockClear();
    await act(async () => {
      document.documentElement.classList.add("dark");
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(post).toHaveBeenCalledWith({ source: "renovote-help", version: 1, type: "theme", theme: "dark" }, ORIGIN));
  });

  it("does not handle rv-help-open when help is off, so callers can fall back", () => {
    auth.features = { ...auth.features, help: false, helpUrl: undefined };
    render(<HelpEmbed />);
    const detail = { handled: false };
    window.dispatchEvent(new CustomEvent("rv-help-open", { detail }));
    expect(detail.handled).toBe(false);
  });
});
