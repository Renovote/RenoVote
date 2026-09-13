import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { PhaseCard } from "@/components/PhaseCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus } from "lucide-react";
import type { Phase } from "@shared/drizzle-schema";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { AddPhaseDialog } from "@/components/AddPhaseDialog";
import { useProject } from "@/contexts/ProjectContext";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function PhasesPage() {
  const { user } = useAuth();
  const { currentProject, isLoading: loadingProjects } = useProject();
  const checklist = PAGE_CHECKLISTS.PhasesPage;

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

  const phaseList = phases ?? [];
  const hasPhases = phaseList.length > 0;

  return (
    <div className="p-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold" data-testid="text-page-title">Phases</h1>
        {currentProject && hasPhases && <AddPhaseDialog projectId={currentProject.id} />}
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
      ) : hasPhases ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {phaseList.map((phase) => (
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
        <div className="py-12 text-center space-y-4 text-muted-foreground">
          <h2 className="text-xl font-semibold text-foreground">No phases yet</h2>
          <p data-testid="text-empty-state">Add your first phase to plan the renovation roadmap.</p>
          <div className="flex justify-center">
            <AddPhaseDialog projectId={currentProject.id} buttonVariant="default" />
          </div>
        </div>
      )}
    </div>
  );
}
