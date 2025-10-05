import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

interface CreateSnapshotDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
}

export function CreateSnapshotDialog({ open, onClose, projectId }: CreateSnapshotDialogProps) {
  const { toast } = useToast();
  const [snapshotName, setSnapshotName] = useState("");

  const createSnapshotMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", `/api/projects/${projectId}/snapshots`, {
        name: snapshotName,
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Snapshot created successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "versions"] });
      setSnapshotName("");
      onClose();
    },
    onError: () => {
      toast({ title: "Failed to create snapshot", variant: "destructive" });
    },
  });

  const handleCreate = () => {
    if (!snapshotName.trim()) {
      toast({ title: "Please enter a snapshot name", variant: "destructive" });
      return;
    }
    createSnapshotMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Create Snapshot</DialogTitle>
          <DialogDescription>
            Save a snapshot of your current draft without publishing to the public site
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <div className="space-y-2">
            <Label htmlFor="snapshot-name">Snapshot Name</Label>
            <Input
              id="snapshot-name"
              placeholder="e.g., Before kitchen redesign"
              value={snapshotName}
              onChange={(e) => setSnapshotName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleCreate();
                }
              }}
              data-testid="input-snapshot-name"
            />
            <p className="text-xs text-muted-foreground">
              Snapshots are saved versions that you can rollback to later
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={createSnapshotMutation.isPending}
            data-testid="button-cancel-snapshot"
          >
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={createSnapshotMutation.isPending}
            data-testid="button-confirm-snapshot"
          >
            {createSnapshotMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Create Snapshot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
