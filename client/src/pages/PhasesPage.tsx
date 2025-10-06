import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { PhaseCard } from "@/components/PhaseCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Project, Phase } from "@shared/schema";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";

export default function PhasesPage() {
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [phaseName, setPhaseName] = useState("");
  const [phaseDescription, setPhaseDescription] = useState("");
  const { user } = useAuth();
  const { currentAddressId } = useAddress();
  const { toast } = useToast();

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

  const createPhaseMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; projectId: string }) => {
      const response = await apiRequest("POST", "/api/phases", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "phases"] });
      setAddDialogOpen(false);
      setPhaseName("");
      setPhaseDescription("");
      toast({ title: "Phase created successfully" });
    },
    onError: () => {
      toast({ title: "Failed to create phase", variant: "destructive" });
    },
  });

  const handleCreatePhase = () => {
    if (!currentProject || !phaseName) return;
    
    createPhaseMutation.mutate({
      name: phaseName,
      description: phaseDescription,
      projectId: currentProject.id,
    });
  };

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
        <Button 
          onClick={() => setAddDialogOpen(true)} 
          disabled={!currentProject}
          data-testid="button-add-phase"
        >
          <Plus className="h-4 w-4 mr-2" />
          Add Phase
        </Button>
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

      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent data-testid="dialog-add-phase">
          <DialogHeader>
            <DialogTitle>Add New Phase</DialogTitle>
            <DialogDescription>Create a new phase for your renovation project</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="phase-name">Phase Name</Label>
              <Input
                id="phase-name"
                value={phaseName}
                onChange={(e) => setPhaseName(e.target.value)}
                placeholder="Enter phase name"
                data-testid="input-phase-name"
              />
            </div>
            <div>
              <Label htmlFor="phase-description">Description</Label>
              <Textarea
                id="phase-description"
                value={phaseDescription}
                onChange={(e) => setPhaseDescription(e.target.value)}
                placeholder="Enter phase description"
                data-testid="input-phase-description"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)} data-testid="button-cancel-phase">
              Cancel
            </Button>
            <Button onClick={handleCreatePhase} disabled={!phaseName} data-testid="button-save-phase">
              Create Phase
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
