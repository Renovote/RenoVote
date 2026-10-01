import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { isTestModeEnabled } from "./testMode";
import { handleTestRequest } from "./testFixtures";

const TEST_MODE_ACTIVE = isTestModeEnabled();

const reportedMissingFixtures = new Set<string>();

function normalizeUrl(raw: string): URL {
  const base = typeof window !== "undefined" ? window.location.origin : "http://localhost";
  const absolute = /^https?:/i.test(raw)
    ? raw
    : raw.startsWith("/")
      ? raw
      : `/${raw}`;
  const parsed = new URL(absolute, base);
  parsed.searchParams.delete("ts");
  return parsed;
}

function maybeHandleTestModeRequest(
  method: string,
  rawUrl: string,
  payload?: unknown,
): Response | null {
  if (!TEST_MODE_ACTIVE) {
    return null;
  }

  try {
    const parsedUrl = normalizeUrl(rawUrl);
    const response = handleTestRequest({ method, url: parsedUrl, payload });
    if (!response) {
      if (import.meta.env.DEV) {
        const key = `${method.toUpperCase()} ${parsedUrl.pathname}`;
        if (!reportedMissingFixtures.has(key)) {
          // eslint-disable-next-line no-console -- surfaced intentionally in test mode
          console.warn(`[TEST_MODE] Missing fixture for ${key}`);
          reportedMissingFixtures.add(key);
        }
      }
    }
    return response;
  } catch (error) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console -- surfaced intentionally in test mode
      console.error("[TEST_MODE] Failed to handle fixture request", method, rawUrl, error);
    }
    return null;
  }
}

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const testModeResponse = maybeHandleTestModeRequest(method, url, data);
  if (testModeResponse) {
    if (!testModeResponse.ok) {
      await throwIfResNotOk(testModeResponse);
    }
    return testModeResponse;
  }

  const res = await fetch(url, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res;
}

/** Bypass the browser HTTP cache for showcase reads with explicit query functions. */
export function fetchFresh(url: string): Promise<Response> {
  const separator = url.includes("?") ? "&" : "?";
  return fetch(`${url}${separator}ts=${Date.now()}`, {
    credentials: "include",
    cache: "no-store",
  });
}

type UnauthorizedBehavior = "returnNull" | "throw";
export function getQueryFn<T>(options: { on401: UnauthorizedBehavior }): QueryFunction<T> {
  const { on401: unauthorizedBehavior } = options;
  return (async ({ queryKey }) => {
    const rawUrl = queryKey.join("/") as string;
    const urlWithCacheBuster = rawUrl.includes("?")
      ? `${rawUrl}&ts=${Date.now()}`
      : `${rawUrl}?ts=${Date.now()}`;

    const testModeResponse = maybeHandleTestModeRequest("GET", rawUrl);
    if (testModeResponse) {
      if (unauthorizedBehavior === "returnNull" && testModeResponse.status === 401) {
        return null as T;
      }
      await throwIfResNotOk(testModeResponse);
      return (await testModeResponse.json()) as T;
    }

    const res = await fetch(urlWithCacheBuster, {
      credentials: "include",
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  }) as QueryFunction<T>;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
