import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FloorplanRoom } from "@contracts/models";
import { Edit2, Trash2 } from "lucide-react";
import { RoomUseControl } from "./RoomUseControl";

interface RoomListProps {
  rooms: FloorplanRoom[];
  onEdit: (room: FloorplanRoom) => void;
  onDelete: (room: FloorplanRoom) => void;
  className?: string;
  emptyMessage?: string;
  /** When set, each room shows what it is for, or a way to decide that together. */
  projectId?: string;
}

export function RoomList({ rooms, onEdit, onDelete, className, emptyMessage, projectId }: RoomListProps) {
  if (!rooms.length) {
    return (
      <div
        className={cn(
          "flex flex-1 items-center justify-center rounded-lg border border-dashed bg-background/50 p-6 text-center text-xs text-muted-foreground",
          className,
        )}
      >
        {emptyMessage ?? "No rooms yet."}
      </div>
    );
  }

  return (
    <div className={cn("grid gap-2", className)}>
      {rooms.map((room) => (
        <div
          key={room.id}
          className="flex items-start justify-between gap-2 rounded-md border bg-card/80 p-2"
          data-testid={`room-item-${room.id}`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div
                className="h-4 w-4 shrink-0 rounded"
                style={{ backgroundColor: room.color || "#3b82f6" }}
              />
              <span className="text-sm font-medium">{room.name}</span>
            </div>
            {projectId && <RoomUseControl projectId={projectId} roomId={room.id} roomName={room.name} />}
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Edit ${room.name}`}
              onClick={() => onEdit(room)}
              data-testid={`button-edit-room-${room.id}`}
            >
              <Edit2 className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${room.name}`}
              onClick={() => onDelete(room)}
              data-testid={`button-delete-room-${room.id}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
