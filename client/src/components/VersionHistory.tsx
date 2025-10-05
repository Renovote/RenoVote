import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { History, RotateCcw, FileText } from "lucide-react";
import { formatDistance } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PublishedVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  publishedAt: string;
  isSnapshot: boolean;
  snapshotName: string | null;
  publishedBy: string | null;
}

interface VersionHistoryProps {
  projectId: string;
}

export function VersionHistory({ projectId }: VersionHistoryProps) {
  const { toast } = useToast();
  const [rollbackDialogOpen, setRollbackDialogOpen] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<PublishedVersion | null>(null);

  const { data: versions, isLoading } = useQuery<PublishedVersion[]>({
    queryKey: ["/api/projects", projectId, "versions"],
    enabled: !!projectId,
  });

  const rollbackMutation = useMutation({
    mutationFn: async (versionId: string) => {
      const response = await apiRequest("POST", `/api/projects/${projectId}/versions/${versionId}/rollback`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Rolled back successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      setRollbackDialogOpen(false);
      setSelectedVersion(null);
    },
    onError: () => {
      toast({ title: "Failed to rollback", variant: "destructive" });
    },
  });

  const handleRollback = (version: PublishedVersion) => {
    setSelectedVersion(version);
    setRollbackDialogOpen(true);
  };

  const confirmRollback = () => {
    if (selectedVersion) {
      rollbackMutation.mutate(selectedVersion.id);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (!versions || versions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <History className="h-12 w-12 text-muted-foreground mb-3" />
        <p className="text-sm text-muted-foreground">
          No version history yet. Publish your first changes to create a version.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-2">
        {versions.map((version, index) => (
          <div
            key={version.id}
            className="flex items-center justify-between rounded-lg border p-4"
            data-testid={`version-${version.versionNumber}`}
          >
            <div className="flex items-start gap-3">
              {version.isSnapshot ? (
                <FileText className="h-5 w-5 text-blue-600 mt-0.5" />
              ) : (
                <History className="h-5 w-5 text-muted-foreground mt-0.5" />
              )}
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-sm font-medium">
                    {version.isSnapshot && version.snapshotName
                      ? version.snapshotName
                      : `Version ${version.versionNumber}`}
                  </p>
                  {index === 0 && (
                    <Badge variant="default" className="text-xs">
                      Current
                    </Badge>
                  )}
                  {version.isSnapshot && (
                    <Badge variant="secondary" className="text-xs">
                      Snapshot
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Published {formatDistance(new Date(version.publishedAt), new Date(), { addSuffix: true })}
                  {version.publishedBy && ` by ${version.publishedBy}`}
                </p>
              </div>
            </div>
            {index !== 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRollback(version)}
                data-testid={`button-rollback-${version.versionNumber}`}
              >
                <RotateCcw className="h-4 w-4 mr-2" />
                Rollback
              </Button>
            )}
          </div>
        ))}
      </div>

      <Dialog open={rollbackDialogOpen} onOpenChange={setRollbackDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Rollback</DialogTitle>
            <DialogDescription>
              Are you sure you want to rollback to{" "}
              {selectedVersion?.isSnapshot && selectedVersion?.snapshotName
                ? selectedVersion.snapshotName
                : `Version ${selectedVersion?.versionNumber}`}
              ?
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-muted-foreground">
              This will replace your current draft with the content from this version. You can
              review the changes before publishing them.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRollbackDialogOpen(false)} data-testid="button-cancel-rollback">
              Cancel
            </Button>
            <Button onClick={confirmRollback} data-testid="button-confirm-rollback">
              Rollback
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
