import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import type { Project, Phase, Idea } from "@shared/schema";
import { PublishPreviewOverlay } from "@/components/PublishPreviewOverlay";
import { Skeleton } from "@/components/ui/skeleton";

export default function PublicPreviewPage() {
  const { user } = useAuth();
  const { currentAddressId } = useAddress();

  const projectsQueryKey = currentAddressId 
    ? [`/api/projects?addressId=${currentAddressId}`] 
    : ["/api/projects"];
  
  const { data: projects, isLoading: loadingProjects } = useQuery<Project[]>({
    queryKey: projectsQueryKey,
    enabled: !!user,
  });

  const currentProject = projects?.[0];

  const { data: phases, isLoading: loadingPhases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  if (loadingProjects || !user) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6">
        <Skeleton className="h-32 w-32 rounded-lg" />
      </div>
    );
  }

  if (!currentAddressId) {
    return (
      <div className="p-6 bg-background">
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Address Selected</h2>
          <p>Please select an address to preview the public showcase.</p>
        </div>
      </div>
    );
  }

  if (!currentProject) {
    return (
      <div className="p-6 bg-background">
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p>Please create a project for this address to preview the public showcase.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 bg-background flex items-center justify-center min-h-full">
      <PublishPreviewOverlay projectId={currentProject.id} phases={phases} ideas={ideas as Idea[]} />
    </div>
  );
}
