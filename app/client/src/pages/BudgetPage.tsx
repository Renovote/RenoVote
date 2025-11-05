import { CostBreakdown } from "@/components/CostBreakdown";
import { useMemo, useState } from "react";
import { useQuery, useQueries } from "@tanstack/react-query";
import type { Phase, Idea, CostItem, Task, TaskCost } from "@shared/drizzle-schema";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useProject } from "@/contexts/ProjectContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

export default function BudgetPage() {
  const { currentProject, isLoading: loadingProjects } = useProject();
  const [selectedPhase, setSelectedPhase] = useState<Phase | null>(null);

  const { data: phases, isLoading: loadingPhases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  const { data: costItems, isLoading: loadingCostItems } = useQuery<CostItem[]>({
    queryKey: selectedPhase ? ["/api/phases", selectedPhase.id, "cost-items"] : ["phase-cost-items", null],
    enabled: Boolean(selectedPhase?.id),
  });

  const detailedBreakdown = useMemo(() => {
    return (
      costItems?.map((item) => ({
        category: item.category,
        estimated: Number(item.estimatedCost ?? 0),
        actual: Number(item.actualCost ?? 0),
      })) ?? []
    );
  }, [costItems]);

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
              <div key={phase.id} className="space-y-3">
                <CostBreakdown
                  title={phase.name}
                  items={[
                    {
                      category: "Estimated",
                      estimated: Number(phase.estimatedCost),
                      actual: Number(phase.estimatedCost),
                    },
                    {
                      category: "Actual",
                      estimated: phaseActual,
                      actual: phaseActual,
                    },
                  ]}
                />
                <div className="flex justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedPhase(phase)}
                    data-testid={`button-budget-breakdown-${phase.id}`}
                  >
                    View detailed breakdown
                  </Button>
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-muted-foreground">No budget data yet.</p>
        )}
      </div>

      <Dialog open={Boolean(selectedPhase)} onOpenChange={(open) => !open && setSelectedPhase(null)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>{selectedPhase?.name ?? "Phase"} Budget</DialogTitle>
            <DialogDescription>
              Detailed estimated and actual costs for this phase.
            </DialogDescription>
          </DialogHeader>
          {loadingCostItems ? (
            <div className="py-6 text-sm text-muted-foreground">Loading cost items…</div>
          ) : selectedPhase && detailedBreakdown.length > 0 ? (
            <CostBreakdown title={selectedPhase.name} items={detailedBreakdown} showReceipts />
          ) : (
            <div className="py-6 text-sm text-muted-foreground">
              No detailed cost items recorded for this phase yet.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
