import { useQuery } from "@tanstack/react-query";
import { getQueryFn, queryClient } from "@/lib/queryClient";
import type { User } from "@shared/drizzle-schema";

export function useAuth() {
  const { data: user, isLoading } = useQuery<User | null>({
    queryKey: ["/api/auth/user"],
    retry: false,
    queryFn: getQueryFn<User | null>({ on401: "returnNull" }),
  });

  const logout = async () => {
    await fetch("/api/auth/sign-out", { method: "POST" });
    await Promise.all([
      queryClient.removeQueries({ queryKey: ["/api/auth/user"] }),
      queryClient.removeQueries({ queryKey: ["/api/projects"] }),
      queryClient.removeQueries({ queryKey: ["/api/addresses"] }),
    ]);
    window.location.href = "/";
  };

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    logout,
  };
}
