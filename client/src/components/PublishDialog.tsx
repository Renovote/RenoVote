import { useEffect, useState } from "react";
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
import { Loader2, AlertCircle, Check, X, Lightbulb, Layers } from "lucide-react";

interface PublishDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ChangeItem {
  type: 'phase' | 'idea';
  action: 'added' | 'removed';
  id: string;
  name: string;
  item: any;
}

interface ChangesSummary {
  isFirstPublish: boolean;
  changes: ChangeItem[];
  newPhases?: any[];
  removedPhases?: any[];
  newIdeas?: any[];
  removedIdeas?: any[];
  settingsChanged?: boolean;
  totalChanges: number;
}

export function PublishDialog({ projectId, open, onOpenChange }: PublishDialogProps) {
  const [description, setDescription] = useState("");
  const [propertiesDirty, setPropertiesDirty] = useState(false);
  const [propertyChanges, setPropertyChanges] = useState<Array<{ label: string; from: string; to: string }>>([]);
  const { toast } = useToast();

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ dirty?: boolean; changes?: Array<{ label: string; from: string; to: string }> }>).detail;
      setPropertiesDirty(detail?.dirty === true);
      setPropertyChanges(detail?.changes ?? []);
    };
    window.addEventListener("renovote:showcase-dirty", handler);
    return () => window.removeEventListener("renovote:showcase-dirty", handler);
  }, []);

  const { data: changes, isLoading: loadingChanges } = useQuery<ChangesSummary>({
    queryKey: ["/api/projects", projectId, "changes-summary"],
    enabled: open,
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest(
        "POST",
        `/api/projects/${projectId}/publish`,
        { description: description.trim() || undefined }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "published-versions"] });
      toast({
        title: "Published successfully",
        description: "Your changes are now live on the public showcase.",
      });
      setDescription("");
      window.dispatchEvent(new CustomEvent("renovote:showcase-dirty", { detail: false }));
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

  const hasChanges = propertiesDirty || (changes?.totalChanges ?? 0) > 0;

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
          ) : changes || propertiesDirty ? (
            <div className="space-y-3">
              <div className="text-sm font-medium">Changes to Publish:</div>
              {propertyChanges.length > 0 ? propertyChanges.map((change) => <div key={change.label} className="rounded-md bg-muted/50 p-2 text-sm"><span className="font-medium">{change.label}:</span> {change.from || "Empty"} → {change.to}</div>) : propertiesDirty && <div className="rounded-md bg-muted/50 p-2 text-sm"><span className="font-medium">Showcase properties</span> updated</div>}
              
              {changes?.changes && changes.changes.length > 0 ? (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2">
                  {changes.changes.map((change) => (
                    <div 
                      key={`${change.type}-${change.id}`}
                      className="flex items-start gap-2 p-2 rounded-md bg-muted/50"
                      data-testid={`change-item-${change.type}-${change.action}`}
                    >
                      {change.type === 'phase' ? (
                        <Layers className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
                      ) : (
                        <Lightbulb className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium truncate">{change.name}</span>
                          <Badge 
                            variant={change.action === 'added' ? 'default' : 'secondary'}
                            className="gap-1 flex-shrink-0"
                            data-testid={`badge-${change.action}`}
                          >
                            {change.action === 'added' ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <X className="h-3 w-3" />
                            )}
                            {change.action}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground capitalize">{change.type}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {(changes.newPhases && changes.newPhases.length > 0 || (changes.removedPhases && changes.removedPhases.length > 0)) && (
                    <div className="flex items-center gap-2" data-testid="text-phases-changes">
                      <span className="text-sm text-muted-foreground">Phases:</span>
                      {changes.newPhases && changes.newPhases.length > 0 && (
                        <Badge variant="default" className="gap-1" data-testid="badge-added-phases">
                          <Check className="h-3 w-3" />
                          {changes.newPhases.length} added
                        </Badge>
                      )}
                      {changes.removedPhases && changes.removedPhases.length > 0 && (
                        <Badge variant="secondary" className="gap-1" data-testid="badge-removed-phases">
                          <X className="h-3 w-3" />
                          {changes.removedPhases.length} removed
                        </Badge>
                      )}
                    </div>
                  )}
                  {(changes.newIdeas && changes.newIdeas.length > 0 || (changes.removedIdeas && changes.removedIdeas.length > 0)) && (
                    <div className="flex items-center gap-2" data-testid="text-ideas-changes">
                      <span className="text-sm text-muted-foreground">Ideas:</span>
                      {changes.newIdeas && changes.newIdeas.length > 0 && (
                        <Badge variant="default" className="gap-1" data-testid="badge-added-ideas">
                          <Check className="h-3 w-3" />
                          {changes.newIdeas.length} added
                        </Badge>
                      )}
                      {changes.removedIdeas && changes.removedIdeas.length > 0 && (
                        <Badge variant="secondary" className="gap-1" data-testid="badge-removed-ideas">
                          <X className="h-3 w-3" />
                          {changes.removedIdeas.length} removed
                        </Badge>
                      )}
                    </div>
                  )}
                </div>
              )}

              {changes.settingsChanged && !propertiesDirty && (
                <div className="flex items-center gap-2 mt-2" data-testid="text-visibility-changed">
                  <span className="text-sm text-muted-foreground">Visibility settings updated</span>
                </div>
              )}
            </div>
          ) : null}

          {hasChanges && (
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
