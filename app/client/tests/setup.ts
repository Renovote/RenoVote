import { afterEach, beforeEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// Ensure test mode fixtures are always active for client-side data fetching.
vi.stubEnv("VITE_TEST_MODE", "1");
vi.stubEnv("TEST_MODE", "1");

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
