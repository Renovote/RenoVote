import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardTitle } from "@/components/ui/card";
import { RefreshCcw, Upload, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface FloorplanHeaderProps {
  scopeLabel: string;
  scopeDescription: string;
  floorplanScope: "address" | "project";
  addressRoomCount: number;
  projectRoomCount: number;
  onSwitchClick: () => void;
  onUploadClick: () => void;
  onToggleAddRoom: () => void;
  addingRoom: boolean;
  canSwitch: boolean;
  canUpload: boolean;
  canAddRoom: boolean;
}

export function FloorplanHeader({
  scopeLabel,
  scopeDescription,
  floorplanScope,
  addressRoomCount,
  projectRoomCount,
  onSwitchClick,
  onUploadClick,
  onToggleAddRoom,
  addingRoom,
  canSwitch,
  canUpload,
  canAddRoom,
}: FloorplanHeaderProps) {
  const metaLabel =
    floorplanScope === "address"
      ? `${addressRoomCount} shared room${addressRoomCount === 1 ? "" : "s"}`
      : `${projectRoomCount} project room${projectRoomCount === 1 ? "" : "s"}`;

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle>Floorplan</CardTitle>
          <Badge variant={floorplanScope === "address" ? "secondary" : "outline"}>
            {scopeLabel}
          </Badge>
          <Badge variant="outline" className="text-xs font-normal">
            {metaLabel}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">{scopeDescription}</p>
      </div>
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
        <Button
          variant="outline"
          size="sm"
          onClick={onSwitchClick}
          disabled={!canSwitch}
          data-testid="button-switch-floorplan"
        >
          <RefreshCcw className="mr-2 h-4 w-4" />
          Switch Floorplan
        </Button>
        <Button
          variant={canUpload ? "outline" : "ghost"}
          size="sm"
          onClick={onUploadClick}
          disabled={!canUpload}
          data-testid="button-upload-floorplan"
          className={cn(!canUpload && "opacity-60")}
        >
          <Upload className="mr-2 h-4 w-4" />
          Upload
        </Button>
        <Button
          variant={addingRoom ? "default" : "outline"}
          size="sm"
          onClick={onToggleAddRoom}
          disabled={!canAddRoom}
          data-testid="button-add-room"
        >
          <Plus className="mr-2 h-4 w-4" />
          {addingRoom ? "Finish Room" : "Add Room"}
        </Button>
      </div>
    </div>
  );
}
