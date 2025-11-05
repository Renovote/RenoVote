import { useMemo } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { FloorplanAsset } from "@/types/floorplan";

interface FloorplanSwitchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assets?: FloorplanAsset[];
  loading: boolean;
  currentAddressName?: string;
  effectiveFloorplanUrl: string | null;
  addressDefaultFloorplanUrl: string | null;
  projectOverrideFloorplanUrl: string | null;
  canApplyProject: boolean;
  onApplyAsset: (scope: "project" | "address", asset: FloorplanAsset) => void;
  applyAssetPending: boolean;
  pendingAction: { scope: "project" | "address"; assetId: string } | null;
  onRequestDelete: (asset: FloorplanAsset | null) => void;
  deleteCandidate: FloorplanAsset | null;
  onConfirmDelete: () => void;
  deletePending: boolean;
}

export function FloorplanSwitchDialog({
  open,
  onOpenChange,
  assets,
  loading,
  currentAddressName,
  effectiveFloorplanUrl,
  addressDefaultFloorplanUrl,
  projectOverrideFloorplanUrl,
  canApplyProject,
  onApplyAsset,
  applyAssetPending,
  pendingAction,
  onRequestDelete,
  deleteCandidate,
  onConfirmDelete,
  deletePending,
}: FloorplanSwitchDialogProps) {
  const hasAssets = Boolean(assets && assets.length > 0);
  const title = useMemo(
    () => `Switch Floorplan${currentAddressName ? ` for ${currentAddressName}` : ""}`,
    [currentAddressName],
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              Select an existing floorplan uploaded for this address. You can apply it to the project or promote it as
              the default address layout.
            </DialogDescription>
          </DialogHeader>
          {loading ? (
            <div className="py-6 text-sm text-muted-foreground">Loading floorplans…</div>
          ) : hasAssets ? (
            <div className="space-y-3">
              {assets!.map((asset) => {
                const isAddressDefault = addressDefaultFloorplanUrl === asset.url;
                const isProjectOverride = projectOverrideFloorplanUrl === asset.url;
                const isCurrent = effectiveFloorplanUrl === asset.url;
                const pendingProject =
                  applyAssetPending &&
                  pendingAction?.scope === "project" &&
                  pendingAction.assetId === asset.id;
                const pendingAddress =
                  applyAssetPending &&
                  pendingAction?.scope === "address" &&
                  pendingAction.assetId === asset.id;

                return (
                  <div
                    key={asset.id}
                    className="flex flex-col gap-4 rounded-lg border p-3 sm:flex-row"
                    data-testid={`floorplan-asset-${asset.id}`}
                  >
                    <div className="h-24 w-full overflow-hidden rounded-md border bg-muted sm:h-24 sm:w-40">
                      <img src={asset.url} alt={asset.label ?? "Floorplan"} className="h-full w-full object-cover" />
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{asset.label ?? "Floorplan"}</p>
                        {isAddressDefault && <span className="text-xs text-muted-foreground">Address default</span>}
                        {isProjectOverride && (
                          <span className="text-xs text-muted-foreground">Project override</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isCurrent ? (
                          <Button variant="secondary" size="sm" disabled data-testid={`button-current-floorplan-${asset.id}`}>
                            Current
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onApplyAsset("project", asset)}
                            disabled={!canApplyProject || applyAssetPending}
                            data-testid={`button-switch-floorplan-${asset.id}`}
                          >
                            {pendingProject && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Switch
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onApplyAsset("address", asset)}
                          disabled={isAddressDefault || applyAssetPending}
                          data-testid={`button-set-default-floorplan-${asset.id}`}
                        >
                          {pendingAddress && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                          Set Default
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => onRequestDelete(asset)}
                          disabled={deletePending && deleteCandidate?.id === asset.id}
                          aria-label="Delete floorplan"
                          data-testid={`button-delete-floorplan-${asset.id}`}
                        >
                          {deletePending && deleteCandidate?.id === asset.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                        <a href={asset.url} target="_blank" rel="noopener noreferrer" className="text-xs font-medium underline">
                          Open in new tab
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-sm text-muted-foreground">
              No floorplans uploaded for this address yet. Upload a floorplan to get started.
            </div>
          )}
          <DialogFooter className="flex justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteCandidate)} onOpenChange={(next) => !next && onRequestDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Floorplan</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the selected floorplan from the address. Projects already pointing at this URL will keep it,
              but it will disappear from the switcher.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={onConfirmDelete}
              disabled={deletePending}
              data-testid="button-confirm-delete-floorplan"
            >
              {deletePending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
