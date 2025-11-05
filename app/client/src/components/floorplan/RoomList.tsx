import { Button } from "@/components/ui/button";
import type { FloorplanRoom } from "@shared/drizzle-schema";
import { Edit2, Trash2 } from "lucide-react";

interface RoomListProps {
  rooms: FloorplanRoom[];
  onEdit: (room: FloorplanRoom) => void;
  onDelete: (room: FloorplanRoom) => void;
}

export function RoomList({ rooms, onEdit, onDelete }: RoomListProps) {
  if (!rooms.length) {
    return null;
  }

  return (
    <div className="mt-4 space-y-2">
      <h3 className="text-sm font-semibold text-muted-foreground">Rooms</h3>
      <div className="grid gap-2">
        {rooms.map((room) => (
          <div
            key={room.id}
            className="flex items-center justify-between rounded-md border p-2"
            data-testid={`room-item-${room.id}`}
          >
            <div className="flex items-center gap-2">
              <div
                className="h-4 w-4 rounded"
                style={{ backgroundColor: room.color || "#3b82f6" }}
              />
              <span className="text-sm font-medium">{room.name}</span>
            </div>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onEdit(room)}
                data-testid={`button-edit-room-${room.id}`}
              >
                <Edit2 className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onDelete(room)}
                data-testid={`button-delete-room-${room.id}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
