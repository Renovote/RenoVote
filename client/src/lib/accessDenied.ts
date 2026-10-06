import { useSyncExternalStore } from "react";

// Which projects the server has said the signed-in person can't open. Set by the
// query cache (see queryClient.ts) when a project-scoped request comes back
// with the API's "forbidden" code, and read by RequireProject to replace the
// page with the "no access" screen. In memory only: a reload re-checks.
const forbiddenProjects = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function markProjectForbidden(projectId: string): void {
  if (forbiddenProjects.has(projectId)) return;
  forbiddenProjects.add(projectId);
  emit();
}

export function clearProjectForbidden(projectId?: string): void {
  const changed = projectId ? forbiddenProjects.delete(projectId) : forbiddenProjects.size > 0;
  if (!projectId) forbiddenProjects.clear();
  if (changed) emit();
}

export function useProjectForbidden(projectId: string | null | undefined): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => Boolean(projectId) && forbiddenProjects.has(projectId as string),
    () => false,
  );
}
