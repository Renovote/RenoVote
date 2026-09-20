import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { CostBreakdown } from "./CostBreakdown";
import { ProgressBar } from "./ProgressBar";
import { InlineProjectField } from "./InlineProjectField";
import { InlineStatus } from "./InlineStatus";
import { ItemVisibilitySettings } from "./ItemVisibilitySettings";
import { DollarSign, Trash2, Settings } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { Phase, PhaseVisibilityOverride, Idea, CostItem } from "@contracts/models";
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
import { useState } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { formatCurrency } from "@/lib/currency";
import { ensureArray, normalizeCostItems, toNumberOrZero } from "@/lib/utils";

interface PhaseCardProps {
  phase: Phase;
}

export function PhaseCard({ phase }: PhaseCardProps) {
  const { id, projectId, name: title, status, progress, description, startDate, endDate, isPublic } = phase;
  const estimatedCost = toNumberOrZero(phase.estimatedCost);
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";

  const { data: phaseIdeas } = useQuery<Idea[]>({
    queryKey: [`/api/phases/${id}/ideas`],
  });

  const ideaList = ensureArray(phaseIdeas);
  const ideaActualCost = ideaList.reduce((sum, idea) => sum + toNumberOrZero(idea.actualCost), 0);
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [showBulkPublicAlert, setShowBulkPublicAlert] = useState(false);
  const [showBudgetDialog, setShowBudgetDialog] = useState(false);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const { toast } = useToast();

  const { data: visibilityOverride } = useQuery<PhaseVisibilityOverride | null>({
    queryKey: ["/api/phases", id, "visibility-override"],
  });

  const { data: costItems, isLoading: loadingCostItems } = useQuery<CostItem[]>({
    queryKey: ["/api/phases", id, "cost-items"],
    enabled: showBudgetDialog,
  });

  const costBreakdownItems = normalizeCostItems(costItems ?? []);

  const detailedEstimatedTotal = costBreakdownItems.reduce((sum, item) => sum + item.estimated, 0);
  const detailedActualTotal = costBreakdownItems.reduce((sum, item) => sum + item.actual, 0);

  const displayEstimated = costBreakdownItems.length > 0 ? detailedEstimatedTotal : estimatedCost;
  const displayActual = costBreakdownItems.length > 0 ? detailedActualTotal : ideaActualCost;
  const isOverBudget = displayActual > displayEstimated;

  const deletePhaseMutation = useMutation({
    mutationFn: async () => apiRequest("DELETE", `/api/phases/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({ title: "Phase deleted", description: "The phase has been removed from your project." });
    },
    onError: () => toast({ variant: "destructive", title: "Error", description: "Failed to delete phase. Please try again." }),
  });

  const update = useMutation({
    mutationFn: (changes: Record<string, unknown>) => apiRequest("PATCH", `/api/phases/${id}`, changes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
    },
    onError: () => toast({ title: "Could not save phase", variant: "destructive" }),
  });

  const bulkUpdateIdeasMutation = useMutation({
    mutationFn: async () => apiRequest("POST", `/api/phases/${id}/ideas/bulk-visibility`, { isPublic: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({ title: "Ideas updated", description: "All ideas in this phase have been made public." });
    },
    onError: () => toast({ variant: "destructive", title: "Error", description: "Failed to update ideas. Please try again." }),
  });

  const handleDelete = () => {
    deletePhaseMutation.mutate();
    setShowDeleteAlert(false);
  };

  const handlePublicToggle = (nextPublic: boolean) => {
    if (nextPublic && !isPublic && ideaList.length > 0) {
      setShowBulkPublicAlert(true);
      return;
    }
    update.mutate({ isPublic: nextPublic });
  };

  const handleConfirmBulkPublic = (alsoMakeIdeasPublic: boolean) => {
    update.mutate({ isPublic: true });
    if (alsoMakeIdeasPublic) bulkUpdateIdeasMutation.mutate();
    setShowBulkPublicAlert(false);
  };

  return (
    <>
      <Card className="phase-card relative overflow-hidden hover-elevate transition-all" data-testid={`card-phase-${id}`}>
        <div className="absolute right-3 top-3 z-10">
          <Button variant="outline" size="icon" aria-label={`Delete ${title}`} disabled={deletePhaseMutation.isPending} onClick={() => setShowDeleteAlert(true)} data-testid="button-delete-phase">
            <Trash2 className="size-4" />
          </Button>
        </div>

        <CardHeader className="phase-card-header pb-3">
          <CardTitle className="pr-10 text-xl">
            <InlineProjectField label="Phase name" value={title} required onSave={name => update.mutateAsync({ name: name.trim() })}>{title}</InlineProjectField>
          </CardTitle>
          <div className="text-sm text-muted-foreground"><InlineProjectField label="Phase description" value={description ?? ""} multiline onSave={description => update.mutateAsync({ description })}>{description || "Add a description"}</InlineProjectField></div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <InlineStatus label="Phase status" value={status} disabled={update.isPending} onChange={status => update.mutate({ status })} options={[{ value: "pending", label: "Pending" }, { value: "in_progress", label: "In Progress" }, { value: "completed", label: "Completed" }]} />
            <Label htmlFor={`phase-public-${id}`}><Badge variant={isPublic ? "default" : "secondary"}>{isPublic ? "Public" : "Private"}</Badge></Label>
            <Switch id={`phase-public-${id}`} checked={isPublic} disabled={update.isPending} onCheckedChange={handlePublicToggle} />
          </div>

          <div>
            <div className="mb-2 flex justify-between text-sm">
              <span className="text-muted-foreground">Progress</span>
              <InlineProjectField label="Phase progress" inputType="number" value={String(progress ?? 0)} onSave={value => {
                const amount = Number(value);
                if (!Number.isInteger(amount) || amount < 0 || amount > 100) return Promise.reject(new Error("Enter a percentage between 0 and 100"));
                return update.mutateAsync({ progress: amount });
              }}><span className="font-semibold">{progress}%</span></InlineProjectField>
            </div>
            <ProgressBar value={progress} />
          </div>

          <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
            <InlineProjectField label="Phase start date" inputType="date" value={startDate ? new Date(startDate).toISOString().slice(0, 10) : ""} onSave={value => update.mutateAsync({ startDate: value || null })}>Start date · {startDate ? new Date(startDate).toLocaleDateString() : "Add"}</InlineProjectField>
            <InlineProjectField label="Phase end date" inputType="date" value={endDate ? new Date(endDate).toISOString().slice(0, 10) : ""} onSave={value => update.mutateAsync({ endDate: value || null })}>End date · {endDate ? new Date(endDate).toLocaleDateString() : "Add"}</InlineProjectField>
          </div>

          <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-muted-foreground" />
              <div className="text-sm">
                <span className="text-muted-foreground">Budget: </span>
                <span className="font-mono font-semibold" data-testid="text-estimated-cost">
                  <InlineProjectField label="Phase estimated cost" inputType="number" value={estimatedCost.toString()} onSave={value => update.mutateAsync({ estimatedCost: value || "0" })}>{formatCurrency(estimatedCost, currency)}</InlineProjectField>
                </span>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 text-sm sm:items-end">
              <span>
                <span className="text-muted-foreground">Spent: </span>
                <span className={`font-mono font-semibold ${isOverBudget ? "text-destructive" : "text-chart-3"}`} data-testid="text-actual-cost">
                  {formatCurrency(displayActual, currency)}
                </span>
              </span>
              <Button variant="ghost" size="sm" className="h-auto px-0 underline underline-offset-4" onClick={() => setShowBudgetDialog(true)} data-testid="button-phase-budget">
                View breakdown
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t pt-3">
            <Button size="sm" variant="outline" onClick={() => setVisibilityOpen(!visibilityOpen)} data-testid="button-phase-visibility">
              <Settings data-icon="inline-start" />
              Sharing
            </Button>
          </div>

          <ItemVisibilitySettings
            inline
            open={visibilityOpen}
            onClose={() => setVisibilityOpen(false)}
            type="phase"
            item={phase}
            override={visibilityOverride ?? null}
            projectId={projectId}
          />
        </CardContent>
      </Card>

      <Dialog open={showBudgetDialog} onOpenChange={setShowBudgetDialog}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Budget Breakdown</DialogTitle>
            <DialogDescription>View detailed estimated and actual costs for {title}.</DialogDescription>
          </DialogHeader>
          {loadingCostItems ? (
            <div className="py-6 text-sm text-muted-foreground">Loading cost items…</div>
          ) : costBreakdownItems.length > 0 ? (
            <CostBreakdown items={costBreakdownItems} title={title} showReceipts />
          ) : (
            <div className="py-6 text-sm text-muted-foreground">No detailed cost items recorded for this phase yet.</div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Phase</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete "{title}"? This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-delete">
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
              This phase has {ideaList.length} idea{ideaList.length !== 1 ? 's' : ''} assigned to it. Would you like to make all of them public as well?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => handleConfirmBulkPublic(false)} data-testid="button-phase-only">Phase Only</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleConfirmBulkPublic(true)} data-testid="button-phase-and-ideas">Phase & Ideas</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
