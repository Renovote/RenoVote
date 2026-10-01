import { queryClient } from "@/lib/queryClient";

/** A new published version changes the public snapshot and its directory entries. */
export async function refreshPublishedShowcase(projectId: string): Promise<void> {
  await queryClient.invalidateQueries({
    predicate: query => {
      const [root, id] = query.queryKey;
      if (root === "/api/showcase") return id === projectId;
      if (root === "/api/projects") return id === projectId || id === undefined;
      if (typeof root === "string" && root.startsWith("/api/projects?")) return true;
      return root === "/api/public-projects" || root === "/api/public-addresses";
    },
  });
}
