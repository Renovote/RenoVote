import { MutationCache, QueryCache, QueryClient, QueryFunction } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { markProjectForbidden } from "@/lib/accessDenied";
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

/** A failed API call. `message` is always safe to show to a person. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Stable machine-readable code from the API (e.g. "plan_limit"), when it sent one. */
    readonly code?: string,
    /** The id the server logged this failure under; quote it to support. */
    readonly reference?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function friendlyStatusMessage(status: number): string {
  if (status === 401) return "Please sign in to continue.";
  if (status === 403) return "You don't have access to that.";
  if (status === 404) return "We couldn't find that.";
  if (status === 429) return "Too many requests. Please try again shortly.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "That didn't work. Please try again.";
}

const SAFE_TOKEN = /^[A-Za-z0-9._-]{1,64}$/;

// Only the API's own `code`, `message` and `reference` fields are ever read.
// Raw response bodies (an HTML error page from a proxy, a stray stack trace)
// never reach the UI. On server faults the reference is added to the message so
// it shows up in toasts, ready to quote to support.
async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    let message: string | undefined;
    let code: string | undefined;
    let reference: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.message === "string" && body.message.length <= 300) message = body.message;
      if (typeof body?.code === "string" && SAFE_TOKEN.test(body.code)) code = body.code;
      if (typeof body?.reference === "string" && SAFE_TOKEN.test(body.reference)) reference = body.reference;
    } catch {
      // not JSON: use the generic wording below
    }
    reference ??= res.headers.get("x-request-id")?.match(SAFE_TOKEN)?.[0];
    const base = message ?? friendlyStatusMessage(res.status);
    const shown = res.status >= 500 && reference ? `${base} (Reference: ${reference})` : base;
    throw new ApiError(res.status, shown, code, reference);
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
  // The shared demo accepts a rating without keeping it (see server/config/demo-policy.ts).
  if (res.headers.get("x-demo-notice") === "rating") {
    toast({ title: "Thanks for the rating", description: "This is a demo, so it won't be updated." });
  }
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

// A 401 on a signed-in session means it ended (expired, signed out elsewhere).
// Mark the session as ended once, so the router sends people to sign in, instead
// of leaving every open query to fail with its own error toast.
let lastExpiryNotice = 0;
function handleSessionExpiry(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401) return;
  const status = queryClient.getQueryData<{ authenticated?: boolean }>(["/api/session/status"]);
  if (!status?.authenticated) return; // never signed in: a public page, nothing expired
  queryClient.setQueryData(["/api/session/status"], { ...status, authenticated: false });
  queryClient.removeQueries({ queryKey: ["/api/auth/user"] });
  if (Date.now() - lastExpiryNotice > 10_000) {
    lastExpiryNotice = Date.now();
    toast({ title: "Your session has expired", description: "Please sign in again to continue." });
  }
}

// The API's project-access check answers every request for a project the person
// can't open with the same coded 403, so one failing read means the whole
// project is off limits. Role-limited 403s (no code) and plan limits (code
// "plan_limit") stay inline messages: they concern one action, not the page.
const PROJECT_URL = /^\/api\/projects\/([^/?#]+)/;
function handleProjectAccess(error: unknown, queryKey: readonly unknown[]) {
  if (!(error instanceof ApiError) || error.status !== 403 || error.code !== "forbidden") return;
  const url = queryKey.filter((part) => typeof part === "string" || typeof part === "number").join("/");
  const projectId = url.match(PROJECT_URL)?.[1];
  if (projectId) markProjectForbidden(projectId);
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      handleSessionExpiry(error);
      handleProjectAccess(error, query.queryKey);
    },
  }),
  mutationCache: new MutationCache({ onError: handleSessionExpiry }),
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
