import { CostBreakdown } from "@/components/CostBreakdown";
import { useQuery } from "@tanstack/react-query";
import type { Phase, Idea } from "@shared/drizzle-schema";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useProject } from "@/contexts/ProjectContext";

export default function BudgetPage() {
  const { currentProject, isLoading: loadingProjects } = useProject();

  const { data: phases, isLoading: loadingPhases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  return (
    <div className="p-6 bg-background space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Budget Analysis</h1>
        <p className="text-muted-foreground">Track costs across all phases</p>
      </div>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {loadingProjects ? (
          <>
            <Skeleton className="h-64 w-full rounded-lg" />
            <Skeleton className="h-64 w-full rounded-lg" />
          </>
        ) : !currentProject ? (
          <div className="text-muted-foreground">
            <p className="mb-4">Create a project to analyze its budget.</p>
            <CreateProjectDialog
              trigger={
                <Button data-testid="button-create-first-project">
                  <Plus className="h-4 w-4 mr-2" />
                  Create Your First Project
                </Button>
              }
            />
          </div>
        ) : loadingPhases ? (
          <>
            <Skeleton className="h-64 w-full rounded-lg" />
            <Skeleton className="h-64 w-full rounded-lg" />
          </>
        ) : phases && phases.length > 0 ? (
          phases.slice(0, 4).map((phase) => {
            const phaseIdeas = ideas?.filter(idea => (idea as any).phaseId === phase.id) || [];
            const phaseActual = phaseIdeas.reduce((sum, idea) => sum + Number((idea as any).actualCost || 0), 0);
            return (
              <CostBreakdown
                key={phase.id}
                title={phase.name}
                items={[
                  { 
                    category: "Estimated", 
                    estimated: Number(phase.estimatedCost), 
                    actual: Number(phase.estimatedCost) 
                  },
                  { 
                    category: "Actual", 
                    estimated: phaseActual, 
                    actual: phaseActual 
                  },
                ]}
              />
            );
          })
        ) : (
          <p className="text-muted-foreground">No budget data yet.</p>
        )}
      </div>
    </div>
  );
}
