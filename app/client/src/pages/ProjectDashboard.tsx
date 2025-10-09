import { StatsCard } from "@/components/StatsCard";
import { PhaseCard } from "@/components/PhaseCard";
import { CostBreakdown } from "@/components/CostBreakdown";
import { AddIdeaDialog } from "@/components/AddIdeaDialog";
import { AddPhaseDialog } from "@/components/AddPhaseDialog";
import { Home, LayoutDashboard, Lightbulb, DollarSign, Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import type { Project, Phase, Idea } from "@shared/drizzle-schema";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";

export default function ProjectDashboard() {
  const { user } = useAuth();
  const { currentAddressId } = useAddress();

  // Build query key based on whether an address is selected
  const projectsQueryKey = currentAddressId 
    ? [`/api/projects?addressId=${currentAddressId}`] 
    : ["/api/projects"];
  
  const { data: projects, isLoading: loadingProjects} = useQuery<Project[]>({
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

  const completedPhases = phases?.filter((p) => p.status === "completed").length || 0;
  const totalPhases = phases?.length || 0;
  const activeIdeas = ideas?.filter((i) => i.status !== "completed").length || 0;
  
  const totalEstimated = phases?.reduce((sum, p) => sum + Number(p.estimatedCost), 0) || 0;
  const totalProgress = phases?.length 
    ? Math.round(phases.reduce((sum, p) => sum + p.progress, 0) / phases.length)
    : 0;

  if (loadingProjects || !user) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6">
        <Skeleton className="h-32 w-32 rounded-lg" />
      </div>
    );
  }

  return (
    <div className="p-6 bg-background space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Project Overview</h1>
          <p className="text-muted-foreground">Track your renovation progress</p>
        </div>
        {currentProject && (
          <div className="flex gap-2">
            <AddPhaseDialog projectId={currentProject.id} />
            <AddIdeaDialog projectId={currentProject.id} />
          </div>
        )}
      </div>

      {!currentProject ? (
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
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatsCard 
              title="Total Budget" 
              value={`$${Math.round(totalEstimated / 1000)}K`} 
              icon={DollarSign} 
            />
            <StatsCard 
              title="Completed" 
              value={`${completedPhases}/${totalPhases}`} 
              icon={Home} 
              description="Phases" 
            />
            <StatsCard 
              title="Active Ideas" 
              value={String(activeIdeas)} 
              icon={Lightbulb} 
            />
            <StatsCard 
              title="Progress" 
              value={`${totalProgress}%`} 
              icon={LayoutDashboard} 
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Active Phases</h2>
              {loadingPhases ? (
                <Skeleton className="h-32 w-full rounded-lg" />
              ) : phases && phases.length > 0 ? (
                phases.slice(0, 3).map((phase) => (
                  <PhaseCard
                    key={phase.id}
                    id={phase.id}
                    projectId={currentProject.id}
                    title={phase.name}
                    status={phase.status === "completed" ? "completed" : "in-progress"}
                    progress={phase.progress}
                    estimatedCost={Number(phase.estimatedCost)}
                    startDate={phase.startDate ? new Date(phase.startDate).toISOString() : null}
                    endDate={phase.endDate ? new Date(phase.endDate).toISOString() : null}
                    isPublic={phase.isPublic}
                    onClick={() => {}}
                  />
                ))
              ) : (
                <p className="text-muted-foreground">No phases yet. Create one to get started!</p>
              )}
            </div>

            {phases && phases.length > 0 && (
              <CostBreakdown
                items={phases.map((phase) => {
                  const phaseIdeas = ideas?.filter(idea => (idea as any).phaseId === phase.id) || [];
                  const phaseActual = phaseIdeas.reduce((sum, idea) => sum + Number((idea as any).actualCost || 0), 0);
                  return {
                    category: phase.name,
                    estimated: Number(phase.estimatedCost),
                    actual: phaseActual,
                  };
                })}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
