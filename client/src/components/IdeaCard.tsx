import { ShowcaseStory } from "./ShowcaseStory";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { VoteButton } from "./VoteButton";
import { Progress } from "@/components/ui/progress";
import { StatusBadge, type Status } from "./StatusBadge";
import { DollarSign, MapPin, Trash2, Upload, Settings, Calendar, Archive, ArchiveRestore } from "lucide-react";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import type { FeaturedItem, Idea, IdeaVisibilityOverride } from "@contracts/models";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { ShowcaseVideoSurface } from "@/components/ShowcaseVideo";
import { MediaDisplay } from "@/components/MediaDisplay";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { formatCurrency } from "@/lib/currency";
import type { Phase, Task } from "@contracts/models";
import { FeaturedItemCard } from "./FeaturedItemCard";
import { IdeaItemsEditor } from "./IdeaItemsEditor";
import { InlineProjectField } from "./InlineProjectField";
import { InlineStatus } from "./InlineStatus";
import { IdeaPhotos } from "./IdeaPhotos";
import type { IdeaCardSize } from "./IdeaCardCollection";

interface IdeaCardProps {
  id: string;
  projectId?: string;
  phaseId?: string | null;
  taskId?: string | null;
  title: string;
  description: string;
  imageUrls: string[] | null;
  status: Status;
  votes: number;
  actualCost?: number;
  startDate?: string | null;
  endDate?: string | null;
  rooms?: string[];
  isPublic?: boolean;
  isArchived?: boolean;
  verified?: boolean;
  onRoomClick?: (room: string) => void;
  showPrice?: boolean;
  showDates?: boolean;
  className?: string;
  showVoting?: boolean;
  size?: IdeaCardSize;
  /** Public presentation is the default; admin screens explicitly enable management. */
  showAdminControls?: boolean;
  progress?: number | null;
  contextLabel?: string | null;
  featuredItems?: FeaturedItem[];
}

export function IdeaCard({ 
  id,
  projectId,
  phaseId,
  taskId,
  title, 
  description, 
  imageUrls, 
  status, 
  votes,
  actualCost,
  startDate,
  endDate,
  rooms = [],
  isPublic = false,
  isArchived = false,
  verified = false,
  onRoomClick,
  showPrice = true,
  showDates = true,
  className,
  showVoting = true,
  size = "full",
  showAdminControls = false,
  progress,
  contextLabel,
  featuredItems = [],
}: IdeaCardProps) {
  const editableStatus: Status = status === "in_progress" ? "in-progress" : status;
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [showTaskDialog, setShowTaskDialog] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(taskId || null);
  const { toast } = useToast();
  const { inPreviewMode, onEditIdea } = usePreviewMode();
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";

  const { data: visibilityOverride } = useQuery<IdeaVisibilityOverride | null>({
    queryKey: ["/api/ideas", id, "visibility-override"],
    enabled: !!id && inPreviewMode,
  });

  const { data: phases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", projectId, "phases"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/phases`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch phases");
      return response.json();
    },
    enabled: !!projectId && showTaskDialog,
  });

  const { data: currentTask } = useQuery<Task | null>({
    queryKey: ["/api/tasks", taskId],
    queryFn: async () => {
      if (!taskId) return null;
      const response = await fetch(`/api/tasks/${taskId}`, {
        credentials: "include",
      });
      if (!response.ok) return null;
      return response.json();
    },
    enabled: !!taskId && showAdminControls,
  });

  const { data: availableTasks } = useQuery<Task[]>({
    queryKey: ["/api/projects", projectId, "tasks"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/tasks`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch tasks");
      return response.json();
    },
    enabled: !!projectId && showAdminControls,
  });

  const deleteIdeaMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/ideas/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Idea deleted",
        description: "The idea has been removed from your project.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to delete idea. Please try again.",
      });
    },
  });

  const inlineUpdate = useMutation({
    mutationFn: (changes: Record<string, unknown>) => apiRequest("PATCH", `/api/ideas/${id}`, changes),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
    },
    onError: () => toast({ title: "Could not save idea", variant: "destructive" }),
  });

  const updateTaskMutation = useMutation({
    mutationFn: async (newTaskId: string | null) => {
      return await apiRequest("PATCH", `/api/ideas/${id}`, { taskId: newTaskId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", selectedTaskId, "ideas"] });
      if (taskId) {
        queryClient.invalidateQueries({ queryKey: ["/api/tasks", taskId, "ideas"] });
      }
      toast({
        title: "Task assignment updated",
        description: "The task has been updated successfully.",
      });
      setShowTaskDialog(false);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update task assignment.",
      });
    },
  });

  const handleTaskUpdate = () => {
    updateTaskMutation.mutate(selectedTaskId);
  };

  const handleDelete = () => {
    deleteIdeaMutation.mutate();
    setShowDeleteAlert(false);
  };

  const archiveMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/ideas/${id}/${isArchived ? "unarchive" : "archive"}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      toast({ title: isArchived ? "Idea restored" : "Idea archived" });
    },
    onError: (error: Error) => toast({ title: "Could not update idea", description: error.message, variant: "destructive" }),
  });

  return (
    <>
      <Card className={`showcase-timeline-card relative ${size === "half" ? "idea-card-half" : size === "auto" ? "idea-card-auto" : ""} overflow-hidden hover-elevate transition-all break-inside-avoid mb-4 ${className ?? ""}`} data-note-anchor={`card:${id}`} data-testid={`card-idea-${id}`} data-card-size={size}>
        {showAdminControls && projectId && (
          <div className="absolute top-3 right-3 z-10 flex gap-2">
            <Button variant="outline" size="icon" aria-label={isArchived ? `Unarchive ${title}` : `Archive ${title}`} disabled={archiveMutation.isPending} onClick={() => archiveMutation.mutate()} data-testid={`button-archive-idea-${id}`}>
              {isArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            </Button>
            <Button variant="outline" size="icon" aria-label={`Delete ${title}`} onClick={() => setShowDeleteAlert(true)} data-testid={`button-delete-idea-${id}`}><Trash2 className="size-4" /></Button>
          </div>
        )}
        {!!isArchived && <Badge variant="outline" className="absolute top-3 left-3 z-10" data-testid={`badge-archived-idea-${id}`}>Archived</Badge>}
        <div className="idea-card-media">
        <div className="relative aspect-[4/3] overflow-hidden">
          <ShowcaseVideoSurface anchor={`card:${id}`} sourceUrl={imageUrls?.[0]}>
          {imageUrls && imageUrls.length > 0 ? (
            <MediaDisplay
              url={imageUrls[0]}
              alt={title}
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-primary/20 via-accent/20 to-primary/10 flex items-center justify-center">
              <div className="text-center space-y-2">
                <Upload className="h-12 w-12 mx-auto text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground/70">No image</p>
              </div>
            </div>
          )}
          </ShowcaseVideoSurface>
          {imageUrls && imageUrls.length > 1 && (
            <Badge className="absolute bottom-3 right-3" variant="secondary">
              +{imageUrls.length - 1} more
            </Badge>
          )}
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
            {showAdminControls && projectId ? <InlineStatus label="Idea status" value={editableStatus} disabled={inlineUpdate.isPending} onChange={status => inlineUpdate.mutate({ status })} testId="select-edit-idea-status" options={[{ value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }, { value: "in-progress", label: "In Progress" }, { value: "completed", label: "Completed" }]} /> : <StatusBadge status={status} />}
          </div>
          {showAdminControls && projectId && (
            <div className="absolute bottom-3 left-3 flex gap-2">
              {inPreviewMode && onEditIdea && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    const idea: Idea = {
                      id,
                      projectId: projectId!,
                      taskId: taskId || null,
                      title,
                      description,
                      imageUrls,
                      status,
                      verified,
                      estimatedCost: null,
                      actualCost: actualCost?.toString() || null,
                      plannedDate: null,
                      reportedAt: null,
                      isPublic,
                      isArchived: false,
                      archivedAt: null,
                      createdById: "",
                      createdAt: new Date(),
                      updatedAt: new Date(),
                    };
                    onEditIdea(idea, visibilityOverride);
                  }}
                  className="bg-background/80 hover:bg-background"
                  data-testid={`gear-idea-${id}`}
                >
                  <Settings className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>
        {showAdminControls && projectId && <IdeaPhotos ideaId={id} projectId={projectId} urls={imageUrls ?? []} />}
        </div>
      
      <CardHeader className="idea-card-header pb-3">
        <h3 className="font-semibold text-lg leading-tight">{showAdminControls && projectId ? <InlineProjectField label="Idea title" value={title} required onSave={title => inlineUpdate.mutateAsync({ title: title.trim() })}>{title}</InlineProjectField> : title}</h3>
        <div className="text-sm text-muted-foreground whitespace-pre-wrap mt-1">{showAdminControls && projectId ? <InlineProjectField label="Idea description" value={description ?? ""} multiline onSave={description => inlineUpdate.mutateAsync({ description })}>{description || "Add a description"}</InlineProjectField> : description}</div>
        <ShowcaseStory anchor={`card:${id}`} projectId={projectId} editable={showAdminControls && !isArchived} />
      </CardHeader>
      
      <CardContent className="idea-card-content space-y-2 pb-3">
        {showAdminControls && projectId && <div className="flex items-center gap-2"><Label htmlFor={`idea-public-${id}`}><Badge variant={isPublic ? "default" : "secondary"}>{isPublic ? "Public" : "Private"}</Badge></Label><Switch id={`idea-public-${id}`} checked={isPublic} disabled={inlineUpdate.isPending} onCheckedChange={isPublic => inlineUpdate.mutate({ isPublic })} /></div>}
        {contextLabel && <div className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4" /><span>{contextLabel}</span></div>}
        {progress !== undefined && progress !== null && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Progress</span><span className="font-medium text-foreground">{Math.max(0, Math.min(100, progress))}%</span>
            </div>
            <Progress value={Math.max(0, Math.min(100, progress))} />
          </div>
        )}
        {showDates && (startDate || endDate) && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            <span>{startDate ? new Date(startDate).toLocaleDateString() : ""}{startDate && endDate ? " – " : ""}{endDate ? new Date(endDate).toLocaleDateString() : ""}</span>
          </div>
        )}
        {rooms.length > 0 && (
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
            <div className="flex flex-wrap gap-1">
              {rooms.map((room) => (
                <Badge 
                  key={room} 
                  variant="secondary" 
                  className={`text-xs ${onRoomClick ? 'cursor-pointer hover-elevate' : ''}`}
                  onClick={() => onRoomClick?.(room)}
                  data-testid={`badge-room-${room.toLowerCase()}`}
                >
                  {room}
                </Badge>
              ))}
            </div>
          </div>
        )}
        
        {showPrice && (showAdminControls || (actualCost !== undefined && actualCost > 0)) && (
          <div className="flex items-center gap-2 text-sm">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <div className="font-mono font-semibold" data-testid={`text-cost-${id}`}>{showAdminControls && projectId ? <InlineProjectField label="Idea estimated cost" inputType="number" value={actualCost?.toString() ?? ""} onSave={actualCost => {
              if (actualCost !== "" && (!Number.isFinite(Number(actualCost)) || Number(actualCost) < 0)) return Promise.reject(new Error("Invalid price"));
              return inlineUpdate.mutateAsync({ actualCost: actualCost || null });
            }}>{actualCost != null ? formatCurrency(actualCost, currency) : "Add estimated cost"}</InlineProjectField> : formatCurrency(actualCost ?? 0, currency)}</div>
          </div>
        )}

        {showAdminControls && projectId ? <IdeaItemsEditor ideaId={id} projectId={projectId} /> : featuredItems.length > 0 && (
          <div className="flex flex-col gap-3">
            {featuredItems.map((item) => <FeaturedItemCard key={item.id} item={item} showPrice={showPrice} compact />)}
          </div>
        )}

        {showAdminControls && projectId && (
          <div className="flex items-center justify-between pt-2 border-t">
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              {currentTask ? (
                <span className="text-muted-foreground">
                  Task: <span className="font-medium text-foreground">{currentTask.name}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">No task assigned</span>
              )}
            </div>
            <Select value={taskId || "_none"} disabled={updateTaskMutation.isPending} onValueChange={value => updateTaskMutation.mutate(value === "_none" ? null : value)}>
              <SelectTrigger aria-label="Idea task" className="h-8 w-auto px-2 py-1 text-sm" data-testid={`button-manage-task-${id}`}><SelectValue placeholder="Assign task" /></SelectTrigger>
              <SelectContent><SelectItem value="_none">No task</SelectItem>{availableTasks?.map(task => <SelectItem key={task.id} value={task.id}>{task.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
      </CardContent>
      
      {showVoting && <CardFooter className="idea-card-footer pt-0">
        <VoteButton
          ideaId={id}
          initialVotes={votes}
          disabled={status === "approved" || status === "rejected"}
        />
      </CardFooter>}
    </Card>

    <Dialog open={showTaskDialog} onOpenChange={setShowTaskDialog}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Manage Task Assignment</DialogTitle>
          <DialogDescription>
            Assign this idea to a task or remove the current assignment.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="task-select">Select Task</Label>
            <Select value={selectedTaskId || "_none"} onValueChange={(value) => setSelectedTaskId(value === "_none" ? null : value)}>
              <SelectTrigger id="task-select" data-testid="select-idea-task">
                <SelectValue placeholder="Select a task" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">No Task</SelectItem>
                {availableTasks?.map((task) => {
                  const taskPhase = phases?.find(p => p.id === task.phaseId);
                  return (
                    <SelectItem key={task.id} value={task.id}>
                      {task.name} {taskPhase && `(${taskPhase.name})`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button 
            type="button" 
            variant="outline" 
            onClick={() => {
              setShowTaskDialog(false);
              setSelectedTaskId(taskId || null);
            }}
          >
            Cancel
          </Button>
          <Button 
            type="button"
            onClick={handleTaskUpdate}
            disabled={updateTaskMutation.isPending || selectedTaskId === taskId}
            data-testid="button-confirm-task-assignment"
          >
            {updateTaskMutation.isPending ? "Updating..." : "Update Task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Idea</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete "{title}"? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete-idea">Cancel</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleDelete}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete-idea"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
  );
}
