import { afterEach, beforeEach, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// Ensure test mode fixtures are always active for client-side data fetching.
vi.stubEnv("VITE_TEST_MODE", "1");
vi.stubEnv("TEST_MODE", "1");

// Several route-level smoke tests wait on a page that only renders once two
// sequential async fetches settle (e.g. project context, then a data query)
// before its heading appears — comfortably under Testing Library's default
// 1000ms findBy*/waitFor timeout locally, but tight enough to flake under a
// loaded CI runner. Vitest's own per-test timeout defaults to 5000ms, so
// this still leaves headroom for a genuinely stuck test to fail loudly.
configure({ asyncUtilTimeout: 4000 });

if (typeof window !== "undefined" && !window.matchMedia) {
  // JSDOM does not implement matchMedia; provide a minimal stub for components relying on it.
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  });
}

if (typeof window !== "undefined" && !("ResizeObserver" in window)) {
  class MockResizeObserver {
    observe() {
      // no-op
    }
    unobserve() {
      // no-op
    }
    disconnect() {
      // no-op
    }
  }
  // @ts-expect-error -- jsdom lacks ResizeObserver implementation
  window.ResizeObserver = MockResizeObserver;
}

afterEach(() => {
  cleanup();
});

beforeEach(async () => {
  const { resetTestModeMemoization } = await import("@/lib/testMode");
  resetTestModeMemoization();
});

// jsdom lacks the pointer-capture and scroll APIs that Radix Select calls when opened by a click.
if (typeof Element !== "undefined") {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
}
