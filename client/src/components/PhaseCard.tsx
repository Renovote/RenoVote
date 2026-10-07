import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { StatusBadge, type Status } from "./StatusBadge";
import { InlineProjectField } from "./InlineProjectField";
import { ItemVisibilitySettings } from "./ItemVisibilitySettings";
import { Calendar, DollarSign, Trash2, Archive, ArchiveRestore } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { Phase, PhaseVisibilityOverride, Idea, Task } from "@contracts/models";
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
import { useState } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { formatCurrency } from "@/lib/currency";
import { ensureArray, toNumberOrZero } from "@/lib/utils";

interface PhaseCardProps {
  phase: Phase;
}

/** A phase's status and completion aren't set by hand; they follow its tasks. */
function deriveFromTasks(tasks: Task[]): { status: Status; progress: number } {
  if (tasks.length === 0) return { status: "pending", progress: 0 };
  const progress = Math.round(tasks.reduce((sum, task) => sum + toNumberOrZero(task.progress), 0) / tasks.length);
  const status: Status = tasks.every(task => task.status === "completed")
    ? "completed"
    : tasks.some(task => task.status === "in_progress" || task.status === "completed")
      ? "in-progress"
      : "pending";
  return { status, progress };
}

export function PhaseCard({ phase }: PhaseCardProps) {
  const { id, projectId, name: title, description, startDate, endDate, isPublic, isArchived } = phase;
  const estimatedCost = toNumberOrZero(phase.estimatedCost);
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";

  const { data: phaseIdeas } = useQuery<Idea[]>({
    queryKey: [`/api/phases/${id}/ideas`],
  });
  const { data: phaseTasks } = useQuery<Task[]>({
    queryKey: ["/api/phases", id, "tasks"],
  });

  const ideaList = ensureArray(phaseIdeas);
  const taskList = ensureArray(phaseTasks);
  const { status, progress } = deriveFromTasks(taskList);

  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [showBulkPublicAlert, setShowBulkPublicAlert] = useState(false);
  const { toast } = useToast();

  const { data: visibilityOverride } = useQuery<PhaseVisibilityOverride | null>({
    queryKey: ["/api/phases", id, "visibility-override"],
  });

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

  const archiveMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/phases/${id}/${isArchived ? "unarchive" : "archive"}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      toast({ title: isArchived ? "Phase restored" : "Phase archived" });
    },
    onError: (error: Error) => toast({ title: "Could not update phase", description: error.message, variant: "destructive" }),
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
      <Card className="phase-card-compact relative overflow-hidden hover-elevate transition-all" data-testid={`card-phase-${id}`}>
        <div className="flex flex-col gap-1.5 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-[8rem] flex-1">
              <h3 className="text-sm font-semibold leading-tight">
                <InlineProjectField label="Phase name" value={title} required onSave={name => update.mutateAsync({ name: name.trim() })}>{title}</InlineProjectField>
              </h3>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!!isArchived && <Badge variant="outline" data-testid="badge-archived-phase">Archived</Badge>}
              <StatusBadge status={status} />
              <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={isArchived ? `Unarchive ${title}` : `Archive ${title}`} disabled={archiveMutation.isPending} onClick={() => archiveMutation.mutate()} data-testid="button-archive-phase">
                {isArchived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
              </Button>
              <Button variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-destructive" aria-label={`Delete ${title}`} disabled={deletePhaseMutation.isPending} onClick={() => setShowDeleteAlert(true)} data-testid="button-delete-phase">
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>

          <div className="text-xs text-muted-foreground">
            <InlineProjectField label="Phase description" value={description ?? ""} multiline onSave={description => update.mutateAsync({ description })} className="line-clamp-1">{description || "Add a description"}</InlineProjectField>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-1.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Calendar className="size-3 shrink-0" />
              <InlineProjectField label="Phase start date" inputType="date" value={startDate ? new Date(startDate).toISOString().slice(0, 10) : ""} onSave={value => update.mutateAsync({ startDate: value || null })}>{startDate ? new Date(startDate).toLocaleDateString() : "Start"}</InlineProjectField>
              <span>–</span>
              <InlineProjectField label="Phase end date" inputType="date" value={endDate ? new Date(endDate).toISOString().slice(0, 10) : ""} onSave={value => update.mutateAsync({ endDate: value || null })}>{endDate ? new Date(endDate).toLocaleDateString() : "End"}</InlineProjectField>
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <DollarSign className="size-3 shrink-0" />
              <span data-testid="text-estimated-cost"><InlineProjectField label="Phase estimated cost" inputType="number" value={estimatedCost.toString()} onSave={value => update.mutateAsync({ estimatedCost: value || "0" })}>{formatCurrency(estimatedCost, currency)}</InlineProjectField></span>
              <span>budget</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" title="Progress follows this phase's task statuses">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
            </div>
            <span className="shrink-0 text-xs font-medium text-muted-foreground">{progress}%</span>
          </div>

          <div className="flex items-center justify-between gap-2 border-t pt-1.5">
            <span className="text-xs font-medium text-muted-foreground">Sharing</span>
            <Switch aria-label={isPublic ? "Make phase private" : "Make phase public"} checked={isPublic} disabled={update.isPending} onCheckedChange={handlePublicToggle} className="scale-90" />
          </div>
          <ItemVisibilitySettings
            inline
            compact
            open
            onClose={() => {}}
            type="phase"
            item={phase}
            override={visibilityOverride ?? null}
            projectId={projectId}
          />
        </div>
      </Card>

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
