import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROOM_COLORS } from "@/components/PolygonDrawingTool";

interface RoomEditorDialogProps {
  open: boolean;
  name: string;
  color: string;
  onNameChange: (value: string) => void;
  onColorChange: (value: string) => void;
  onStartRedraw: () => void;
  onClose: () => void;
  onSave: () => void;
  isSaving: boolean;
  newPolygonPoints?: number;
}

export function RoomEditorDialog({
  open,
  name,
  color,
  onNameChange,
  onColorChange,
  onStartRedraw,
  onClose,
  onSave,
  isSaving,
  newPolygonPoints,
}: RoomEditorDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Room</DialogTitle>
          <DialogDescription>Update the room name, color, or polygon.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Room Name</label>
            <Input
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              placeholder="e.g., Kitchen"
              data-testid="input-edit-room-name"
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Color</label>
            <div className="flex gap-2">
              {ROOM_COLORS.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={`h-8 w-8 rounded-md border-2 transition-all ${
                    color === option.value ? "border-foreground scale-110" : "border-border"
                  }`}
                  style={{ backgroundColor: option.value }}
                  onClick={() => onColorChange(option.value)}
                  title={option.name}
                  data-testid={`button-edit-color-${option.name.toLowerCase()}`}
                />
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Polygon</label>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={onStartRedraw}
              data-testid="button-redraw-polygon"
            >
              Redraw Polygon
            </Button>
            {newPolygonPoints ? (
              <p className="text-xs text-muted-foreground">
                New polygon drawn ({newPolygonPoints} points). Save to apply changes.
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} data-testid="button-cancel-edit">
            Cancel
          </Button>
          <Button onClick={onSave} disabled={!name.trim() || isSaving} data-testid="button-save-edit">
            {isSaving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
