import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Loader2, AlertCircle, Check, X } from "lucide-react";

interface PublishDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ChangesSummary {
  hasChanges: boolean;
  addedPhases: number;
  removedPhases: number;
  addedIdeas: number;
  removedIdeas: number;
  visibilityChanged: boolean;
}

export function PublishDialog({ projectId, open, onOpenChange }: PublishDialogProps) {
  const [description, setDescription] = useState("");
  const { toast } = useToast();

  const { data: changes, isLoading: loadingChanges } = useQuery<ChangesSummary>({
    queryKey: ["/api/projects", projectId, "publish", "changes"],
    enabled: open,
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest(`/api/projects/${projectId}/publish`, {
        method: "POST",
        body: JSON.stringify({ description: description.trim() || undefined }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "versions"] });
      toast({
        title: "Published successfully",
        description: "Your changes are now live on the public showcase.",
      });
      setDescription("");
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast({
        title: "Publish failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handlePublish = () => {
    publishMutation.mutate();
  };

  const hasChanges = changes?.hasChanges ?? false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]" data-testid="dialog-publish">
        <DialogHeader>
          <DialogTitle>Publish Changes</DialogTitle>
          <DialogDescription>
            Review your changes before publishing to the public showcase.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {loadingChanges ? (
            <div className="flex items-center justify-center py-8" data-testid="loading-changes">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : !hasChanges ? (
            <Alert data-testid="alert-no-changes">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                No changes detected. Your public showcase is already up to date.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="space-y-3">
              <div className="text-sm font-medium">Changes Summary:</div>
              <div className="space-y-2">
                {(changes.addedPhases > 0 || changes.removedPhases > 0) && (
                  <div className="flex items-center gap-2" data-testid="text-phases-changes">
                    <span className="text-sm text-muted-foreground">Phases:</span>
                    {changes.addedPhases > 0 && (
                      <Badge variant="default" className="gap-1" data-testid="badge-added-phases">
                        <Check className="h-3 w-3" />
                        {changes.addedPhases} added
                      </Badge>
                    )}
                    {changes.removedPhases > 0 && (
                      <Badge variant="secondary" className="gap-1" data-testid="badge-removed-phases">
                        <X className="h-3 w-3" />
                        {changes.removedPhases} removed
                      </Badge>
                    )}
                  </div>
                )}
                {(changes.addedIdeas > 0 || changes.removedIdeas > 0) && (
                  <div className="flex items-center gap-2" data-testid="text-ideas-changes">
                    <span className="text-sm text-muted-foreground">Ideas:</span>
                    {changes.addedIdeas > 0 && (
                      <Badge variant="default" className="gap-1" data-testid="badge-added-ideas">
                        <Check className="h-3 w-3" />
                        {changes.addedIdeas} added
                      </Badge>
                    )}
                    {changes.removedIdeas > 0 && (
                      <Badge variant="secondary" className="gap-1" data-testid="badge-removed-ideas">
                        <X className="h-3 w-3" />
                        {changes.removedIdeas} removed
                      </Badge>
                    )}
                  </div>
                )}
                {changes.visibilityChanged && (
                  <div className="flex items-center gap-2" data-testid="text-visibility-changed">
                    <span className="text-sm text-muted-foreground">Visibility settings updated</span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Version Description (Optional)</Label>
                <Textarea
                  id="description"
                  data-testid="input-description"
                  placeholder="Describe what changed in this version..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            data-testid="button-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={handlePublish}
            disabled={!hasChanges || publishMutation.isPending}
            data-testid="button-publish"
          >
            {publishMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Publishing...
              </>
            ) : (
              "Publish Now"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
