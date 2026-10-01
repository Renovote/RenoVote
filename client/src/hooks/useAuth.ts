import { useQuery } from "@tanstack/react-query";
import { apiRequest, getQueryFn, queryClient } from "@/lib/queryClient";
import { isTestModeEnabled } from "@/lib/testMode";
import type { User } from "@contracts/models";

interface AuthFeatureFlags {
  emailTemplates: boolean;
  billing: boolean;
  billingUrl: string;
  oauth: boolean;
}

interface AuthStatusResponse {
  authenticated: boolean;
  features?: AuthFeatureFlags;
}

export function useAuth() {
  const testMode = isTestModeEnabled();
  const { data: status, isLoading: statusLoading } = useQuery<AuthStatusResponse>({
    queryKey: ["/api/session/status"],
    retry: false,
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/session/status");
      return (await res.json()) as AuthStatusResponse;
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
  };

  return {
    user,
    isLoading,
    isAuthenticated,
    logout,
    isTestMode: testMode,
    features,
  };
}
