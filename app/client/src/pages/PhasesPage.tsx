import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { PhaseCard } from "@/components/PhaseCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus } from "lucide-react";
import type { Project, Phase } from "@shared/drizzle-schema";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { AddPhaseDialog } from "@/components/AddPhaseDialog";

export default function PhasesPage() {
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

  if (loadingProjects || loadingPhases) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-32" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold" data-testid="text-page-title">Phases</h1>
        {currentProject && <AddPhaseDialog projectId={currentProject.id} />}
      </div>

      {!currentProject ? (
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p className="mb-4" data-testid="text-no-project">Create your first renovation project to get started!</p>
          <CreateProjectDialog 
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
        </div>
      ) : phases && phases.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {phases.map((phase) => (
            <PhaseCard
              key={phase.id}
              id={phase.id}
              projectId={phase.projectId}
              title={phase.name}
              status={phase.status as any}
              progress={phase.progress}
              estimatedCost={Number(phase.estimatedCost) || 0}
              description={phase.description || undefined}
              startDate={phase.startDate ? new Date(phase.startDate).toISOString().split('T')[0] : null}
              endDate={phase.endDate ? new Date(phase.endDate).toISOString().split('T')[0] : null}
              isPublic={phase.isPublic}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          <p data-testid="text-empty-state">No phases yet. Add your first phase to get started.</p>
        </div>
      )}
    </div>
  );
}
