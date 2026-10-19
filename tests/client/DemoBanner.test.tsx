import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoBanner } from "@/components/DemoBanner";
import { formatCountdown, remainingMs } from "@/lib/demoCountdown";
import { queryClient } from "@/lib/queryClient";

describe("the countdown", () => {
  it("formats long and short spans", () => {
    expect(formatCountdown(4 * 3600 * 1000)).toBe("4:00:00");
    expect(formatCountdown((3 * 3600 + 59 * 60 + 12) * 1000)).toBe("3:59:12");
    expect(formatCountdown(61_000)).toBe("1:01");
    expect(formatCountdown(9_000)).toBe("0:09");
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(-5000)).toBe("0:00");
  });

  it("rounds a partial second up, so it reads 0:00 only when it is over", () => {
    expect(formatCountdown(100)).toBe("0:01");
  });

  it("uses the server's clock, not a comparison with this machine's", () => {
    // The server says it is 12:00:00 and the copy ends at 16:00:00. This
    // machine's clock is an hour fast, but only the time since the answer counts.
    const info = { mode: "sandbox" as const, expiresAt: Date.parse("2026-10-19T16:00:00Z"), serverNow: Date.parse("2026-10-19T12:00:00Z") };
    const receivedAt = Date.parse("2026-10-19T13:00:00Z"); // client clock, an hour ahead
    expect(remainingMs(info, receivedAt, receivedAt)).toBe(4 * 3600 * 1000);
    expect(remainingMs(info, receivedAt, receivedAt + 60_000)).toBe(4 * 3600 * 1000 - 60_000);
  });

  it("is zero for the shared view and never negative", () => {
    expect(remainingMs({ mode: "shared", serverNow: 1 }, 0, 0)).toBe(0);
    expect(remainingMs({ mode: "sandbox", expiresAt: 1000, serverNow: 5000 }, 0, 0)).toBe(0);
  });
});

const apiRequest = vi.fn();
vi.mock("@/lib/queryClient", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/queryClient")>()), apiRequest: (...args: unknown[]) => apiRequest(...args) }));

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** Answers the banner's two requests: what the copy's deadline is, and starting over. */
function server(session: unknown, onReset?: () => Response | Promise<Response>) {
  apiRequest.mockImplementation(async (method: string, url: string) => {
    if (method === "GET" && url === "/api/demo/session") return respond(session);
    if (method === "POST" && url === "/api/demo/reset") return onReset ? onReset() : respond({ mode: "sandbox", serverNow: Date.now() });
    throw new Error(`unexpected ${method} ${url}`);
  });
}

function renderBanner() {
  return render(
    <QueryClientProvider client={queryClient}>
      <DemoBanner />
    </QueryClientProvider>,
  );
}

const resets = () => apiRequest.mock.calls.filter(([method, url]) => method === "POST" && url === "/api/demo/reset");

describe("the demo banner", () => {
  const reload = vi.fn();

  beforeEach(() => {
    queryClient.clear();
    reload.mockReset();
    apiRequest.mockReset();
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload } });
  });

  it("tells a visitor their copy is private and counts down to its end", async () => {
    const now = Date.now();
    server({ mode: "sandbox", expiresAt: now + 3 * 3600 * 1000 + 59 * 60 * 1000, lifetimeMs: 4 * 3600 * 1000, serverNow: now });
    renderBanner();
    expect(await screen.findByText(/your copy is private to you/i)).toBeTruthy();
    expect(screen.getByTestId("demo-countdown").textContent).toMatch(/^3:5\d:\d\d$/);
    // And what a visitor can't change: the public side stays as it is.
    expect(screen.getByTestId("demo-banner").textContent).toMatch(/public showcase is fixed, so changing or publishing here won't update it/i);
    expect(screen.getByRole("button", { name: /reset now/i })).toBeTruthy();
    expect(resets()).toHaveLength(0);
  });

  it("starts the visitor over when they press Reset now", async () => {
    const now = Date.now();
    server({ mode: "sandbox", expiresAt: now + 3600 * 1000, lifetimeMs: 4 * 3600 * 1000, serverNow: now });
    renderBanner();
    await userEvent.click(await screen.findByRole("button", { name: /reset now/i }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(resets()).toHaveLength(1);
  });

  it("says so, and stays put, when the reset is refused", async () => {
    const now = Date.now();
    server({ mode: "sandbox", expiresAt: now + 3600 * 1000, lifetimeMs: 4 * 3600 * 1000, serverNow: now }, () => {
      throw new Error("You only just started. Give it a few seconds first.");
    });
    renderBanner();
    await userEvent.click(await screen.findByRole("button", { name: /reset now/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/only just started/i);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /reset now/i }).hasAttribute("disabled")).toBe(false);
  });

  it("offers the shared view's visitor a copy of their own", async () => {
    server({ mode: "shared", serverNow: Date.now() });
    renderBanner();
    expect(await screen.findByText(/shared demo, read-only/i)).toBeTruthy();
    expect(screen.queryByTestId("demo-countdown")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /get my own copy/i }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(resets()).toHaveLength(1);
  });

  it("shows nothing until it knows which kind of visitor this is", async () => {
    apiRequest.mockImplementation(() => new Promise(() => {}));
    const { container } = renderBanner();
    expect(container.querySelector("[data-testid='demo-banner']")).toBeNull();
  });

  it("starts over by itself when the time is up", async () => {
    const now = Date.now();
    server({ mode: "sandbox", expiresAt: now - 1000, lifetimeMs: 4 * 3600 * 1000, serverNow: now });
    renderBanner();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(resets()).toHaveLength(1);
  });
});
