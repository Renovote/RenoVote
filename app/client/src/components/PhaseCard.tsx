import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { StatusBadge, type Status } from "./StatusBadge";
import { CostBreakdown } from "./CostBreakdown";
import { ProgressBar } from "./ProgressBar";
import { MoreVertical, DollarSign, Trash2, Edit, Globe, Lock, Settings } from "lucide-react";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import { useQuery } from "@tanstack/react-query";
import type { Phase, PhaseVisibilityOverride, Idea, CostItem } from "@shared/drizzle-schema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface PhaseCardProps {
  id?: string;
  projectId?: string;
  title: string;
  status: Status;
  progress: number;
  estimatedCost: number;
  description?: string;
  startDate?: string | null;
  endDate?: string | null;
  isPublic?: boolean;
  onClick?: () => void;
  showPrice?: boolean;
  showProgress?: boolean;
  showDates?: boolean;
}

export function PhaseCard({ 
  id,
  projectId,
  title, 
  status, 
  progress, 
  estimatedCost, 
  description,
  startDate,
  endDate,
  isPublic = false,
  onClick,
  showPrice = true,
  showProgress = true,
  showDates = true,
}: PhaseCardProps) {
  const { data: phaseIdeas } = useQuery<Idea[]>({
    queryKey: [`/api/phases/${id}/ideas`],
    enabled: !!id,
  });
  
  const ideaActualCost = phaseIdeas?.reduce((sum, idea) => sum + Number(idea.actualCost || 0), 0) || 0;
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showBulkPublicAlert, setShowBulkPublicAlert] = useState(false);
  const [showBudgetDialog, setShowBudgetDialog] = useState(false);
  const [formData, setFormData] = useState({
    name: title,
    description: description || "",
    estimatedCost: estimatedCost.toString(),
    startDate: startDate ? new Date(startDate).toISOString().split('T')[0] : "",
    endDate: endDate ? new Date(endDate).toISOString().split('T')[0] : "",
    isPublic: isPublic,
  });
  const { toast } = useToast();
  const { inPreviewMode, onEditPhase } = usePreviewMode();
  
  const { data: visibilityOverride } = useQuery<PhaseVisibilityOverride | null>({
    queryKey: ["/api/phases", id, "visibility-override"],
    enabled: !!id && inPreviewMode,
  });

  const { data: costItems, isLoading: loadingCostItems } = useQuery<CostItem[]>({
    queryKey: ["/api/phases", id, "cost-items"],
    enabled: Boolean(showBudgetDialog && id),
  });

  const costBreakdownItems =
    costItems?.map((item) => ({
      category: item.category,
      estimated: Number(item.estimatedCost ?? 0),
      actual: Number(item.actualCost ?? 0),
      receiptUrls: item.receiptUrls ?? [],
      description: item.description ?? undefined,
    })) ?? [];

  const detailedEstimatedTotal = costBreakdownItems.reduce((sum, item) => sum + item.estimated, 0);
  const detailedActualTotal = costBreakdownItems.reduce((sum, item) => sum + item.actual, 0);

  const displayEstimated = costBreakdownItems.length > 0 ? detailedEstimatedTotal : Number(estimatedCost);
  const displayActual = costBreakdownItems.length > 0 ? detailedActualTotal : ideaActualCost;
  const isOverBudget = displayActual > displayEstimated;

  const deletePhaseMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/phases/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Phase deleted",
        description: "The phase has been removed from your project.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to delete phase. Please try again.",
      });
    },
  });

  const updatePhaseMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; estimatedCost: string; startDate?: string; endDate?: string; isPublic: boolean }) => {
      return await apiRequest("PATCH", `/api/phases/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Phase updated",
        description: "The phase has been updated successfully.",
      });
      setShowEditDialog(false);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update phase. Please try again.",
      });
    },
  });

  const bulkUpdateIdeasMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("POST", `/api/phases/${id}/ideas/bulk-visibility`, { isPublic: true });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Ideas updated",
        description: "All ideas in this phase have been made public.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update ideas. Please try again.",
      });
    },
  });

  const handleDelete = () => {
    deletePhaseMutation.mutate();
    setShowDeleteAlert(false);
  };

  const handleEdit = () => {
    setFormData({
      name: title,
      description: description || "",
      estimatedCost: estimatedCost.toString(),
      startDate: startDate ? new Date(startDate).toISOString().split('T')[0] : "",
      endDate: endDate ? new Date(endDate).toISOString().split('T')[0] : "",
      isPublic: isPublic,
    });
    setShowEditDialog(true);
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Check if we're marking the phase as public (and it wasn't public before)
    const isMarkingPublic = !isPublic && formData.isPublic;
    const hasIdeas = phaseIdeas && phaseIdeas.length > 0;
    
    if (isMarkingPublic && hasIdeas) {
      // Show confirmation dialog for bulk updating ideas
      setShowBulkPublicAlert(true);
    } else {
      updatePhaseMutation.mutate(formData);
    }
  };

  const handleConfirmBulkPublic = (alsoMakeIdeasPublic: boolean) => {
    updatePhaseMutation.mutate(formData);
    
    if (alsoMakeIdeasPublic) {
      bulkUpdateIdeasMutation.mutate();
    }
    
    setShowBulkPublicAlert(false);
  };

  return (
    <>
      <Card
        className={`hover-elevate transition-all ${onClick ? "cursor-pointer" : ""}`}
        onClick={onClick}
        data-testid={`card-phase-${id || title.toLowerCase().replace(/\s+/g, '-')}`}
      >
        <CardHeader className="pb-4">
          <div className="flex flex-wrap gap-4">
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-xl flex items-center gap-2">
                  <span className="truncate">{title}</span>
                </CardTitle>
                <StatusBadge status={status} />
                {projectId && (
                  <Badge
                    variant={isPublic ? "default" : "secondary"}
                    className="gap-1"
                    data-testid={`badge-phase-visibility-${id}`}
                  >
                    {isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    {isPublic ? "Public" : "Private"}
                  </Badge>
                )}
              </div>
              {description && <p className="text-sm text-muted-foreground break-words">{description}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {inPreviewMode && id && onEditPhase && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    const phase: Phase = {
                      id: id!,
                      projectId: projectId!,
                      name: title,
                      description: description || null,
                      status,
                      progress,
                      estimatedCost: estimatedCost.toString(),
                      order: 0,
                      startDate: null,
                      endDate: null,
                      isPublic,
                      createdAt: new Date(),
                      updatedAt: new Date(),
                    };
                    onEditPhase(phase, visibilityOverride);
                  }}
                  data-testid={`button-edit-visibility-${id}`}
                >
                  <Settings className="h-4 w-4" />
                </Button>
              )}
              {id && projectId && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={(e) => e.stopPropagation()}
                      data-testid="button-phase-menu"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEdit();
                      }}
                      data-testid="button-edit-phase"
                    >
                      <Edit className="h-4 w-4 mr-2" />
                      Edit Phase
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowDeleteAlert(true);
                      }}
                      className="text-destructive focus:text-destructive"
                      data-testid="button-delete-phase"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete Phase
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {showProgress && (
            <div>
              <div className="flex justify-between text-sm mb-2">
                <span className="text-muted-foreground">Progress</span>
                <span className="font-semibold">{progress}%</span>
              </div>
              <ProgressBar value={progress} />
            </div>
          )}

          {showPrice && (
            <div
              className={`mt-2 grid gap-3 ${showProgress ? "pt-4 border-t" : ""} sm:flex sm:items-center sm:justify-between`}
            >
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <div className="text-sm">
                  <span className="text-muted-foreground">Budget: </span>
                  <span className="font-mono font-semibold" data-testid="text-estimated-cost">
                    ${displayEstimated.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-1 text-sm">
                <span>
                  <span className="text-muted-foreground">Spent: </span>
                  <span
                    className={`font-mono font-semibold ${isOverBudget ? "text-destructive" : "text-chart-3"}`}
                    data-testid="text-actual-cost"
                  >
                    ${displayActual.toLocaleString()}
                  </span>
                </span>
                {id && (
                  <Button
                    variant="link"
                    size="sm"
                    className="px-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowBudgetDialog(true);
                    }}
                    data-testid={`button-phase-budget-${id}`}
                  >
                    View breakdown
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
    </Card>

    <Dialog open={showBudgetDialog} onOpenChange={setShowBudgetDialog}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Budget Breakdown</DialogTitle>
          <DialogDescription>
            View detailed estimated and actual costs for {title}.
          </DialogDescription>
        </DialogHeader>
          {loadingCostItems ? (
            <div className="py-6 text-sm text-muted-foreground">Loading cost items…</div>
          ) : costBreakdownItems.length > 0 ? (
            <CostBreakdown items={costBreakdownItems} title={title} showReceipts />
          ) : (
            <div className="py-6 text-sm text-muted-foreground">
              No detailed cost items recorded for this phase yet.
            </div>
          )}
      </DialogContent>
    </Dialog>

    <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
      <DialogContent className="sm:max-w-[525px]">
        <form onSubmit={handleUpdate}>
          <DialogHeader>
            <DialogTitle>Edit Phase</DialogTitle>
            <DialogDescription>
              Update the phase details for your project.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-phase-name">Phase Name</Label>
              <Input
                id="edit-phase-name"
                placeholder="e.g., Electrical & Plumbing"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                data-testid="input-edit-phase-name"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="edit-phase-description">Description</Label>
              <Textarea
                id="edit-phase-description"
                placeholder="Describe what this phase includes..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
                data-testid="input-edit-phase-description"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-phase-budget">Estimated Cost</Label>
              <Input
                id="edit-phase-budget"
                type="number"
                placeholder="50000"
                value={formData.estimatedCost}
                onChange={(e) => setFormData({ ...formData, estimatedCost: e.target.value })}
                data-testid="input-edit-phase-budget"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-phase-start-date">Start Date</Label>
                <Input
                  id="edit-phase-start-date"
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  data-testid="input-edit-phase-start-date"
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="edit-phase-end-date">End Date</Label>
                <Input
                  id="edit-phase-end-date"
                  type="date"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  data-testid="input-edit-phase-end-date"
                />
              </div>
            </div>

            <div className="flex items-center justify-between space-x-2">
              <div className="space-y-0.5">
                <Label htmlFor="edit-phase-public">Public Visibility</Label>
                <p className="text-sm text-muted-foreground">
                  Make this phase visible on the public showcase
                </p>
              </div>
              <Switch
                id="edit-phase-public"
                checked={formData.isPublic}
                onCheckedChange={(checked) => setFormData({ ...formData, isPublic: checked })}
                data-testid="switch-edit-phase-public"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setShowEditDialog(false)}>
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={updatePhaseMutation.isPending}
              data-testid="button-submit-edit-phase"
            >
              {updatePhaseMutation.isPending ? "Updating..." : "Update Phase"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Phase</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete "{title}"? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleDelete}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog open={showBulkPublicAlert} onOpenChange={setShowBulkPublicAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Make Ideas Public?</AlertDialogTitle>
          <AlertDialogDescription>
            This phase has {phaseIdeas?.length} idea{phaseIdeas?.length !== 1 ? 's' : ''} assigned to it. Would you like to make all of them public as well?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel 
            onClick={() => handleConfirmBulkPublic(false)}
            data-testid="button-phase-only"
          >
            Phase Only
          </AlertDialogCancel>
          <AlertDialogAction 
            onClick={() => handleConfirmBulkPublic(true)}
            data-testid="button-phase-and-ideas"
          >
            Phase & Ideas
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
  );
}
