import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { PhaseCard } from "@/components/PhaseCard";
import { AddPhaseDialog } from "@/components/AddPhaseDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus } from "lucide-react";
import type { Project, Phase } from "@shared/schema";

export default function PhasesPage() {
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const { user } = useAuth();

  const { data: projects, isLoading: loadingProjects } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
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
        <Button onClick={() => setAddDialogOpen(true)} data-testid="button-add-phase">
          <Plus className="h-4 w-4 mr-2" />
          Add Phase
        </Button>
      </div>

      {phases && phases.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {phases.map((phase) => (
            <PhaseCard key={phase.id} phase={phase} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          <p data-testid="text-empty-state">No phases yet. Add your first phase to get started.</p>
        </div>
      )}

      <AddPhaseDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        projectId={currentProject?.id || ""}
      />
    </div>
  );
}
