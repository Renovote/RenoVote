import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Plus } from "lucide-react";
import { useState, type ReactNode, type ComponentProps } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { InsertPhase } from "@contracts/models";

interface AddPhaseDialogProps {
  projectId?: string;
  trigger?: ReactNode;
  buttonVariant?: ComponentProps<typeof Button>["variant"];
  buttonDataTestId?: string;
}

export function AddPhaseDialog({
  projectId,
  trigger,
  buttonVariant = "outline",
  buttonDataTestId = "button-add-phase",
}: AddPhaseDialogProps) {
  const [open, setOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    estimatedCost: "",
    isPublic: false,
    startDate: "",
    endDate: "",
  });
  const { toast } = useToast();

  const createPhaseMutation = useMutation({
    mutationFn: async (data: InsertPhase) => {
      return await apiRequest("POST", `/api/phases`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Phase created",
        description: "Your new phase has been added to the project.",
      });
      setOpen(false);
      setFormData({ name: "", description: "", estimatedCost: "", isPublic: false, startDate: "", endDate: "" });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to create phase. Please try again.",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!projectId) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "No project selected.",
      });
      return;
    }

    const maxOrder = 0;
    
    createPhaseMutation.mutate({
      projectId,
      name: formData.name,
      description: formData.description,
      estimatedCost: formData.estimatedCost || "0",
      status: "pending",
      progress: 0,
      order: maxOrder + 1,
      isPublic: formData.isPublic,
      startDate: formData.startDate ? new Date(formData.startDate) : undefined,
      endDate: formData.endDate ? new Date(formData.endDate) : undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant={buttonVariant} data-testid={buttonDataTestId}>
            <Plus className="h-4 w-4 mr-2" />
            Add Phase
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[525px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Add New Phase</DialogTitle>
            <DialogDescription>
              Create a new phase for your renovation project.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="phase-name">Phase Name</Label>
              <Input
                id="phase-name"
                placeholder="e.g., Electrical & Plumbing"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                data-testid="input-phase-name"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="phase-description">Description</Label>
              <Textarea
                id="phase-description"
                placeholder="Describe what this phase includes..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
                data-testid="input-phase-description"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phase-budget">Estimated Cost</Label>
              <Input
                id="phase-budget"
                type="number"
                placeholder="50000"
                value={formData.estimatedCost}
                onChange={(e) => setFormData({ ...formData, estimatedCost: e.target.value })}
                data-testid="input-phase-budget"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="startDate">Start Date</Label>
                <Input
                  id="startDate"
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  data-testid="input-phase-start-date"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endDate">End Date</Label>
                <Input
                  id="endDate"
                  type="date"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  data-testid="input-phase-end-date"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label htmlFor="phase-public">Make Public</Label>
                <p className="text-sm text-muted-foreground">
                  Publish this phase to your public showcase
                </p>
              </div>
              <Switch
                id="phase-public"
                checked={formData.isPublic}
                onCheckedChange={(checked) => setFormData({ ...formData, isPublic: checked })}
                data-testid="switch-phase-public"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={createPhaseMutation.isPending}
              data-testid="button-submit-phase"
            >
              {createPhaseMutation.isPending ? "Creating..." : "Create Phase"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
