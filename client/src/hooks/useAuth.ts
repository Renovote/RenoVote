import { useQuery } from "@tanstack/react-query";
import { ApiError, apiRequest, getQueryFn, queryClient } from "@/lib/queryClient";
import { isTestModeEnabled } from "@/lib/testMode";
import type { User } from "@contracts/models";

interface AuthFeatureFlags {
  emailTemplates: boolean;
  billing: boolean;
  billingUrl: string;
  oauth: boolean;
  /** The in-app Help panel is on (commercial tenants only); helpUrl is then its origin. */
  help: boolean;
  helpUrl?: string;
  /** The public demo workspace: no sign-in, no sign-out, no plan. */
  demo?: boolean;
}

interface AuthStatusResponse {
  authenticated: boolean;
  /** Demo only: "shared" means no copy of their own yet. */
  demoMode?: "sandbox" | "shared";
  features?: AuthFeatureFlags;
}

export function useAuth() {
  const testMode = isTestModeEnabled();
  const { data: status, isLoading: statusLoading, error: statusError, refetch: refetchStatus } = useQuery<AuthStatusResponse>({
    queryKey: ["/api/session/status"],
    retry: false,
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/session/status");
      const body = (await res.json()) as AuthStatusResponse;
      // Reading the status never makes anything. In the demo, a visitor with no copy
      // asks for one (once; if the demo is full they stay on the shared view).
      if (body.features?.demo && body.demoMode === "shared") {
        const started = await apiRequest("POST", "/api/demo/start").catch(() => null);
        if (started?.ok) return (await (await apiRequest("GET", "/api/session/status")).json()) as AuthStatusResponse;
      }
      return body;
    },
  });

  const shouldFetchUser = status?.authenticated === true;

  const { data: fetchedUser, isLoading: userLoading } = useQuery<User | null>({
    queryKey: ["/api/auth/user"],
    retry: false,
    enabled: shouldFetchUser,
    queryFn: getQueryFn<User | null>({ on401: "returnNull" }),
  });

  const logout = async () => {
    if (!testMode) {
      await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    }
    queryClient.removeQueries({ queryKey: ["/api/session/status"] });
    queryClient.removeQueries({ queryKey: ["/api/auth/user"] });
    queryClient.removeQueries({ queryKey: ["/api/projects"] });
    queryClient.removeQueries({ queryKey: ["/api/addresses"] });
    window.location.href = "/";
  };

  // The status call failing because the service can't be reached (network error
  // or a 5xx) is an outage, not "signed out": the app shows a retry screen
  // instead of bouncing people to the login page.
  const serviceUnavailable =
    !statusLoading && Boolean(statusError) && !(statusError instanceof ApiError && statusError.status < 500);

  const user = shouldFetchUser ? fetchedUser ?? null : null;
  const isAuthenticated = Boolean(user);
  const isLoading = statusLoading || (shouldFetchUser && userLoading);
  // Test mode's fixture-backed status response has no `features` field, so
  // default every flag on there rather than hiding dev-only UI in test runs.
  // oauth stays false even then - see the fixture's own comment in
  // testFixtures.ts for why.
  const features: AuthFeatureFlags = status?.features ?? {
    emailTemplates: testMode,
    billing: testMode,
    billingUrl: "https://openstarterkit.dev/billing",
    oauth: false,
    help: false,
    demo: false,
  };

  return {
    user,
    isLoading,
    isAuthenticated,
    serviceUnavailable,
    retryConnection: () => void refetchStatus(),
    logout,
    isTestMode: testMode,
    features,
  };
}
