import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { StatsCard } from "@/components/StatsCard";
import { PhaseCard } from "@/components/PhaseCard";
import { CostBreakdown } from "@/components/CostBreakdown";
import { AddIdeaDialog } from "@/components/AddIdeaDialog";
import { AddPhaseDialog } from "@/components/AddPhaseDialog";
import { Home, LayoutDashboard, Lightbulb, DollarSign, Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import type { Phase, Idea } from "@shared/drizzle-schema";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { useProject } from "@/contexts/ProjectContext";
import { cn, ensureArray, safeAverage, toNumberOrZero } from "@/lib/utils";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function ProjectDashboard() {
  const { user } = useAuth();
  const { currentProject, isLoading: loadingProjects } = useProject();
  const checklist = PAGE_CHECKLISTS.ProjectDashboard;

  const { data: phases, isLoading: loadingPhases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  const phaseList = ensureArray(phases);
  const ideaList = ensureArray(ideas);

  const completedPhases = phaseList.filter((phase) => phase?.status === "completed").length;
  const totalPhases = phaseList.length;
  const activeIdeas = ideaList.filter((idea) => idea?.status !== "completed").length;

  const totalEstimated = phaseList.reduce((sum, phase) => sum + toNumberOrZero((phase as any)?.estimatedCost), 0);
  const totalProgress = Math.round(
    safeAverage(phaseList.map((phase) => toNumberOrZero((phase as any)?.progress))),
  );

  const layoutContainerRef = useRef<HTMLDivElement>(null);
  const overviewTextRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [useStackedLayout, setUseStackedLayout] = useState(false);

  const updateLayoutMode = useCallback(() => {
    const containerWidth = layoutContainerRef.current?.clientWidth ?? 0;
    const textWidth = overviewTextRef.current?.scrollWidth ?? 0;
    const actionsWidth = actionsRef.current?.scrollWidth ?? 0;

    // gap-3 translates to 0.75rem which is 12px at the default root size
    const horizontalGap = 12;
    const shouldStack = textWidth + actionsWidth + horizontalGap > containerWidth;

    setUseStackedLayout((previous) => (previous === shouldStack ? previous : shouldStack));
  }, []);

  useLayoutEffect(() => {
    if (typeof window === "undefined" || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(() => {
      updateLayoutMode();
    });

    const observedElements = [layoutContainerRef.current, overviewTextRef.current, actionsRef.current].filter(
      (element): element is Element => Boolean(element),
    );

    if (observedElements.length === 0) {
      return;
    }

    observedElements.forEach((element) => observer.observe(element));
    updateLayoutMode();

    return () => observer.disconnect();
  }, [updateLayoutMode]);

  if (loadingProjects || !user) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6">
        <Skeleton className="h-32 w-32 rounded-lg" />
      </div>
    );
  }

  return (
    <div className="p-6 bg-background space-y-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div
        ref={layoutContainerRef}
        className={cn(
          "grid gap-3 items-start",
          useStackedLayout ? "grid-cols-1" : "grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_auto]",
        )}
      >
        <div ref={overviewTextRef} className="space-y-1 min-w-0">
          <h1 className="text-3xl font-bold whitespace-nowrap">Project Overview</h1>
          <p className="text-muted-foreground">Track your renovation progress</p>
        </div>
        {currentProject && (
          <div
            ref={actionsRef}
            className={cn(
              "grid gap-2",
              useStackedLayout ? "w-full grid-cols-1" : "sm:grid-cols-2 sm:auto-cols-fr sm:justify-items-end",
            )}
          >
            <AddPhaseDialog
              projectId={currentProject.id}
              trigger={
                <Button
                  variant="outline"
                  className="w-full sm:w-auto min-w-[120px] sm:min-w-[140px]"
                  data-testid="button-add-phase"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Phase
                </Button>
              }
            />
            <AddIdeaDialog
              projectId={currentProject.id}
              trigger={
                <Button className="w-full sm:w-auto min-w-[120px] sm:min-w-[140px]" data-testid="button-add-idea">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Idea
                </Button>
              }
            />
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
              ) : phaseList.length > 0 ? (
                phaseList.slice(0, 3).map((phase) => (
                  <PhaseCard
                    key={phase.id}
                    id={phase.id}
                    projectId={currentProject.id}
                    title={phase.name ?? "Phase"}
                    status={phase.status === "completed" ? "completed" : "in-progress"}
                    progress={toNumberOrZero((phase as any)?.progress)}
                    estimatedCost={toNumberOrZero((phase as any)?.estimatedCost)}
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

            {phaseList.length > 0 && (
              <CostBreakdown
                items={phaseList.map((phase) => {
                  const phaseIdeas = ideaList.filter((idea) => (idea as any)?.phaseId === phase.id);
                  const phaseActual = phaseIdeas.reduce(
                    (sum, idea) => sum + toNumberOrZero((idea as any)?.actualCost),
                    0,
                  );
                  return {
                    category: phase.name ?? "Phase",
                    estimated: toNumberOrZero((phase as any)?.estimatedCost),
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
