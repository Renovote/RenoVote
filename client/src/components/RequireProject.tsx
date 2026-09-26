import type { ReactNode } from "react";
import { useAddress } from "@/contexts/AddressContext";
import { useProject } from "@/contexts/ProjectContext";
import { ProjectRequiredState } from "@/components/ProjectRequiredState";

/** Gate the entire route so page-specific layouts cannot change onboarding. */
export function RequireProject({ children }: { children: ReactNode }) {
  const { isLoading: loadingAddresses, addresses, currentAddressId } = useAddress();
  const { currentProject, projects, isLoading } = useProject();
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

  return children;
}
