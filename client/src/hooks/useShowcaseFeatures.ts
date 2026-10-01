import { useQuery } from "@tanstack/react-query";
import type { ShowcaseFeatures } from "@contracts/entitlements";

export function useShowcaseFeatures(enabled = true) {
  return useQuery<ShowcaseFeatures>({ queryKey: ["/api/entitlements/features"], enabled, staleTime: 30_000, refetchOnWindowFocus: true });
}
