import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { refreshPublishedShowcase } from "@/lib/showcaseCache";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { History, RotateCcw, Loader2, AlertCircle, Camera } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

interface Version {
  id: string;
  projectId: string;
  versionNumber: number;
  description: string | null;
  publishedBy: string;
  createdAt: string | null;
  isLatestPublished: boolean;
}

interface VersionHistoryProps {
  projectId: string;
  trigger?: React.ReactNode;
}

export function VersionHistory({ projectId, trigger }: VersionHistoryProps) {
  const [rollbackVersionId, setRollbackVersionId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { toast } = useToast();

  const { data: versions, isLoading } = useQuery<Version[]>({
    queryKey: ["/api/projects", projectId, "published-versions"],
  });

  const rollbackMutation = useMutation({
    mutationFn: async (versionId: string) => {
      return await apiRequest(
        "POST",
        `/api/projects/${projectId}/rollback/${versionId}`
      );
    },
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "published-versions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      await refreshPublishedShowcase(projectId);
      toast({
        title: "Rolled back successfully",
        description: "Your public showcase has been restored to this version.",
      });
      setRollbackVersionId(null);
    },
    onError: (error: Error) => {
      toast({
        title: "Rollback failed",
        description: error.message,
        variant: "destructive",
      });
      setRollbackVersionId(null);
    },
  });

  const createSnapshot = useMutation({
    mutationFn: async () => {
      const timestamp = new Date().toLocaleString();
      return await apiRequest("POST", `/api/projects/${projectId}/snapshot`, { 
        description: `Snapshot ${timestamp}`
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "published-versions"] });
      toast({ 
        title: "Snapshot created successfully",
        description: "Current state has been saved.",
      });
    },
    onError: (error: Error) => {
      toast({ 
        title: "Failed to create snapshot",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const hasVersions = versions && versions.length > 0;

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
        <DialogContent className="sm:max-w-[500px]" data-testid="dialog-version-history">
          <DialogHeader>
            <div className="flex items-center justify-between gap-4">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  <History className="h-5 w-5" />
                  Version History
                </DialogTitle>
                <DialogDescription>
                  View and restore previous published versions
                </DialogDescription>
              </div>
              <Button
                onClick={() => createSnapshot.mutate()}
                variant="outline"
                size="sm"
                className="gap-2"
                disabled={createSnapshot.isPending}
                data-testid="button-create-snapshot"
              >
                {createSnapshot.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                Snapshot
              </Button>
            </div>
          </DialogHeader>

          <div className="space-y-4">
            {isLoading ? (
              <div className="flex items-center justify-center py-8" data-testid="loading-versions">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : !hasVersions ? (
              <Alert data-testid="alert-no-versions">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  No published versions yet. Publish your first version to start tracking changes.
                </AlertDescription>
              </Alert>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto">
                {versions.map((version, index) => (
                  <div
                    key={version.id}
                    className="flex items-start justify-between gap-4 p-3 rounded-lg border hover-elevate"
                    data-testid={`version-${version.id}`}
                  >
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium" data-testid={`text-version-number-${version.id}`}>
                          Version {version.versionNumber}
                        </span>
                        {version.isLatestPublished && (
                          <Badge variant="default" data-testid="badge-published">
                            Published
                          </Badge>
                        )}
                      </div>
                      {version.description && (
                        <p className="text-sm text-muted-foreground" data-testid={`text-description-${version.id}`}>
                          {version.description}
                        </p>
                      )}
                      {(() => {
                        const date = version.createdAt ? new Date(version.createdAt) : null;
                        const isValidDate = date && !isNaN(date.getTime());
                        return isValidDate ? (
                          <p className="text-xs text-muted-foreground" data-testid={`text-timestamp-${version.id}`}>
                            Published {formatDistanceToNow(date, { addSuffix: true })}
                          </p>
                        ) : null;
                      })()}
                    </div>
                    {!version.isLatestPublished && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRollbackVersionId(version.id)}
                        data-testid={`button-rollback-${version.id}`}
                      >
                        <RotateCcw className="h-4 w-4 mr-2" />
                        Restore
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!rollbackVersionId} onOpenChange={(open) => !open && setRollbackVersionId(null)}>
        <AlertDialogContent data-testid="dialog-rollback-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Restore Version</AlertDialogTitle>
            <AlertDialogDescription>
              This will restore your public showcase to this version. Your current draft changes will not be affected.
              Are you sure you want to continue?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-rollback-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => rollbackVersionId && rollbackMutation.mutate(rollbackVersionId)}
              disabled={rollbackMutation.isPending}
              data-testid="button-rollback-confirm"
            >
              {rollbackMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Restoring...
                </>
              ) : (
                "Restore"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
