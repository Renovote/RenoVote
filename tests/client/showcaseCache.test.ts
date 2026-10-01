import { afterEach, expect, test } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { refreshPublishedShowcase } from "@/lib/showcaseCache";

afterEach(() => queryClient.clear());

test("publishing expires the public snapshot, directory, and matching admin project caches", async () => {
  const affected = [
    ["/api/showcase", "kitchen"],
    ["/api/showcase", "kitchen", "tasks"],
    ["/api/projects", "kitchen", "changes-summary"],
    ["/api/projects", "kitchen", "published-versions"],
    ["/api/projects"],
    ["/api/projects?addressId=home"],
    ["/api/public-projects"],
    ["/api/public-addresses"],
  ];
  const unrelated = [["/api/showcase", "garden"], ["/api/projects", "garden"], ["/api/addresses"]];
  for (const key of [...affected, ...unrelated]) queryClient.setQueryData(key, { old: true });

  await refreshPublishedShowcase("kitchen");

  for (const key of affected) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of unrelated) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
});
