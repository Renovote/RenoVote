import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Loader2, Upload as UploadIcon } from "lucide-react";
import { useRef } from "react";

interface FloorplanUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentAddressName?: string;
  selectedFile: File | null;
  onFileChange: (file: File | null) => void;
  label: string;
  onLabelChange: (value: string) => void;
  applyToAddress: boolean;
  onApplyToAddressChange: (value: boolean) => void;
  promoteAsDefault: boolean;
  onPromoteAsDefaultChange: (value: boolean) => void;
  onSubmit: () => void;
  isSubmitting: boolean;
  canSubmit: boolean;
}

export function FloorplanUploadDialog({
  open,
  onOpenChange,
  currentAddressName,
  selectedFile,
  onFileChange,
  label,
  onLabelChange,
  applyToAddress,
  onApplyToAddressChange,
  promoteAsDefault,
  onPromoteAsDefaultChange,
  onSubmit,
  isSubmitting,
  canSubmit,
}: FloorplanUploadDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    onFileChange(file);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload Floorplan</DialogTitle>
          <DialogDescription>
            Upload a new floorplan image for {currentAddressName ?? "this address"}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            variant="outline"
            className="w-full"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSubmitting}
          >
            <UploadIcon className="mr-2 h-4 w-4" />
            Choose File
          </Button>
          {selectedFile && (
            <p className="text-xs text-muted-foreground">
              Selected file: {selectedFile.name}
            </p>
          )}
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="floorplan-label">
              Label (optional)
            </label>
            <Input
              id="floorplan-label"
              value={label}
              onChange={(event) => onLabelChange(event.target.value)}
              placeholder="e.g. Main level layout"
              disabled={isSubmitting}
            />
          </div>
          <div className="space-y-4 rounded-lg border p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Apply to all projects at this address</p>
                <p className="text-xs text-muted-foreground">
                  Replaces the default floorplan for {currentAddressName ?? "this address"}.
                </p>
              </div>
              <Switch
                checked={applyToAddress}
                onCheckedChange={(checked) => {
                  onApplyToAddressChange(checked);
                  if (checked) {
                    onPromoteAsDefaultChange(false);
                  }
                }}
                disabled={isSubmitting}
              />
            </div>
            {!applyToAddress && (
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Set as default for new projects</p>
                  <p className="text-xs text-muted-foreground">
                    Share this layout with future projects while keeping this override.
                  </p>
                </div>
                <Switch
                  checked={promoteAsDefault}
                  onCheckedChange={onPromoteAsDefaultChange}
                  disabled={isSubmitting}
                />
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button onClick={onSubmit} disabled={!canSubmit || isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Upload Floorplan
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
