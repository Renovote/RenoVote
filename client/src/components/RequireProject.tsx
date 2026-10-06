import type { ReactNode } from "react";
import { useAddress } from "@/contexts/AddressContext";
import { useProject } from "@/contexts/ProjectContext";
import { ProjectRequiredState } from "@/components/ProjectRequiredState";
import { ForbiddenScreen } from "@/components/ErrorScreen";
import { clearProjectForbidden, useProjectForbidden } from "@/lib/accessDenied";
import { queryClient } from "@/lib/queryClient";

/** Gate the entire route so page-specific layouts cannot change onboarding. */
export function RequireProject({ children }: { children: ReactNode }) {
  const { isLoading: loadingAddresses, addresses, currentAddressId } = useAddress();
  const { currentProject, projects, isLoading, setCurrentProjectId } = useProject();
  const forbidden = useProjectForbidden(currentProject?.id);
  const isSettling = loadingAddresses || isLoading
    || Boolean(addresses?.length && !currentAddressId)
    || Boolean(projects?.length && !currentProject);

  if (isSettling || !currentProject) {
    return (
      <div className="flex min-h-[60vh] w-full items-center justify-center p-6" data-testid="project-required-page">
        <ProjectRequiredState isLoading={isSettling} />
      </div>
    );
  }

  if (forbidden && currentProject) {
    const otherProject = projects?.find((project) => project.id !== currentProject.id);
    return (
      <ForbiddenScreen
        onSwitchProject={otherProject ? () => setCurrentProjectId(otherProject.id) : undefined}
        onRetry={() => {
          clearProjectForbidden(currentProject.id);
          void queryClient.invalidateQueries();
        }}
      />
    );
  }

  return children;
}
