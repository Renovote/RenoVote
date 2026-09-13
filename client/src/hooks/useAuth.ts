import { useQuery } from "@tanstack/react-query";
import { apiRequest, getQueryFn, queryClient } from "@/lib/queryClient";
import { isTestModeEnabled } from "@/lib/testMode";
import type { User } from "@shared/drizzle-schema";

interface AuthStatusResponse {
  authenticated: boolean;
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
      await fetch("/api/auth/sign-out", { method: "POST" });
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

  return {
    user,
    isLoading,
    isAuthenticated,
    logout,
    isTestMode: testMode,
  };
}
