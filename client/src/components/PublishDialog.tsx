import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle2, XCircle, AlertCircle } from "lucide-react";
import { Separator } from "@/components/ui/separator";

interface PublishDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
}

interface DraftChange {
  type: "added" | "modified" | "removed";
  category: "phase" | "idea" | "floorplan" | "visibility";
  itemId: string;
  itemName: string;
  description?: string;
}

export function PublishDialog({ open, onClose, projectId }: PublishDialogProps) {
  const { toast } = useToast();
  const [isPublishing, setIsPublishing] = useState(false);

  const { data: draftChanges, isLoading } = useQuery<DraftChange[]>({
    queryKey: ["/api/projects", projectId, "draft-changes"],
    enabled: open && !!projectId,
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      setIsPublishing(true);
      const response = await apiRequest("POST", `/api/projects/${projectId}/publish`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Changes published successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      setIsPublishing(false);
      onClose();
    },
    onError: () => {
      toast({ title: "Failed to publish changes", variant: "destructive" });
      setIsPublishing(false);
    },
  });

  const handlePublish = () => {
    publishMutation.mutate();
  };

  const getChangeIcon = (type: DraftChange["type"]) => {
    switch (type) {
      case "added":
        return <CheckCircle2 className="h-4 w-4 text-green-600" />;
      case "removed":
        return <XCircle className="h-4 w-4 text-red-600" />;
      case "modified":
        return <AlertCircle className="h-4 w-4 text-blue-600" />;
    }
  };

  const getChangeBadgeVariant = (type: DraftChange["type"]) => {
    switch (type) {
      case "added":
        return "default";
      case "removed":
        return "destructive";
      case "modified":
        return "secondary";
    }
  };

  const groupedChanges = draftChanges?.reduce((acc, change) => {
    if (!acc[change.category]) {
      acc[change.category] = [];
    }
    acc[change.category].push(change);
    return acc;
  }, {} as Record<string, DraftChange[]>);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Publish Changes</DialogTitle>
          <DialogDescription>
            Review and approve changes before publishing to the public site
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto py-4">
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : !draftChanges || draftChanges.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="h-12 w-12 text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">
                No changes to publish. Your draft is up to date with the published version.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">
                  {draftChanges.length} change{draftChanges.length !== 1 ? "s" : ""} ready to publish
                </p>
              </div>

              <Separator />

              {groupedChanges && Object.entries(groupedChanges).map(([category, changes]) => (
                <div key={category} className="space-y-2">
                  <h4 className="text-sm font-semibold capitalize">{category}s</h4>
                  <div className="space-y-2">
                    {changes.map((change, idx) => (
                      <div
                        key={`${change.itemId}-${idx}`}
                        className="flex items-start gap-3 rounded-lg border p-3"
                        data-testid={`change-${change.type}-${change.category}`}
                      >
                        {getChangeIcon(change.type)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="text-sm font-medium truncate">{change.itemName}</p>
                            <Badge variant={getChangeBadgeVariant(change.type)} className="capitalize text-xs">
                              {change.type}
                            </Badge>
                          </div>
                          {change.description && (
                            <p className="text-xs text-muted-foreground">{change.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={isPublishing} data-testid="button-cancel-publish">
            Cancel
          </Button>
          <Button
            onClick={handlePublish}
            disabled={isPublishing || !draftChanges || draftChanges.length === 0}
            data-testid="button-confirm-publish"
          >
            {isPublishing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Publish Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
