import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import { vi } from "vitest";

interface RenderAppOptions {
  route?: string;
  authenticated?: boolean;
}

export async function renderApp({ route = "/", authenticated = true }: RenderAppOptions = {}): Promise<RenderResult> {
  window.history.replaceState({}, "Test", route);

  // Start each render with a clean module graph so memoized test-mode values reset.
  vi.resetModules();
  vi.stubEnv("VITE_TEST_MODE", "1");
  vi.stubEnv("TEST_MODE", "1");
  vi.unmock("@/hooks/useAuth");

  const testMode = await import("@/lib/testMode");
  testMode.resetTestModeMemoization();
  testMode.isTestModeEnabled();

  const originalFetch = globalThis.fetch?.bind(globalThis);
  const { handleTestRequest } = await import("@/lib/testFixtures");

  const fetchStub = async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? (typeof input === "object" && "method" in input ? (input as Request).method : "GET")).toUpperCase();
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const url = new URL(rawUrl, window.location.origin);
    let payload: unknown;
    if (init?.body != null) {
      if (typeof init.body === "string") {
        try {
          payload = JSON.parse(init.body);
        } catch {
          payload = init.body;
        }
      } else {
        payload = init.body;
      }
    }

    const response = handleTestRequest({ method, url, payload });
    if (response) {
      return response;
    }

    if (!originalFetch) {
      throw new Error("Fetch is not available in this environment");
    }
    return originalFetch(input as RequestInfo, init);
  };

  globalThis.fetch = fetchStub;
  if (typeof window !== "undefined") {
    window.fetch = fetchStub as typeof window.fetch;
  }

  if (authenticated) {
    vi.doMock("@/hooks/useAuth", () => ({
      useAuth: () => ({
        user: {
          id: "user-demo-001",
          email: "avery.stone@example.com",
          name: "Avery Stone",
          firstName: "Avery",
          lastName: "Stone",
          profileImageUrl: null,
        },
        isLoading: false,
        isAuthenticated: true,
        logout: vi.fn(),
        isTestMode: true,
        features: { emailTemplates: true, billing: true, billingUrl: "https://openstarterkit.dev/billing" },
      }),
    }));
  } else {
    vi.doMock("@/hooks/useAuth", () => ({
      useAuth: () => ({
        user: null,
        isLoading: false,
        isAuthenticated: false,
        logout: vi.fn(),
        isTestMode: true,
        features: { emailTemplates: true, billing: true, billingUrl: "https://openstarterkit.dev/billing" },
      }),
    }));
  }

  const [{ queryClient }, { default: App }] = await Promise.all([
    import("@/lib/queryClient"),
    import("@/App"),
  ]);

  queryClient.clear();

  const result = render(<App />);

  return result;
}
