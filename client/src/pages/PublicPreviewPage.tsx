import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import type { Project, Phase, Idea } from "@shared/schema";
import { PublishPreviewOverlay } from "@/components/PublishPreviewOverlay";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";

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
          <p className="mb-4">Create your first renovation project to get started!</p>
          <CreateProjectDialog 
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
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
