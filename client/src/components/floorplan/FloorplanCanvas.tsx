import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { FloorplanRoom } from "@contracts/models";

type DrawingToolHandle =
  | {
      controlPanel: ReactNode;
      overlay: ReactNode;
    }
  | null;

interface FloorplanCanvasProps {
  floorplanUrl: string | null;
  rooms: FloorplanRoom[];
  selectedRoom: FloorplanRoom | null;
  drawingTool: DrawingToolHandle;
  redrawingTool: DrawingToolHandle;
  imageRef: React.RefObject<HTMLDivElement>;
  onRoomPinClick: (event: React.MouseEvent<HTMLButtonElement>, room: FloorplanRoom) => void;
  className?: string;
}

/**
 * Rooms are simple percentage-positioned pins over a fixed 16:9 image box —
 * the same layout the public showcase already uses (LandingPage.tsx), so an
 * admin-placed pin lands in the same spot visitors see. No pan/zoom library:
 * it's just a responsive image, which is what actually needs to work on mobile.
 */
export function FloorplanCanvas({
  floorplanUrl,
  rooms,
  selectedRoom,
  drawingTool,
  redrawingTool,
  imageRef,
  onRoomPinClick,
  className,
}: FloorplanCanvasProps) {
  const showPlaceholder = !floorplanUrl;

  return (
    <div className={cn("flex h-full flex-col gap-4", className)}>
      {drawingTool?.controlPanel}
      {redrawingTool?.controlPanel}

      <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
        <div
          ref={imageRef}
          className="absolute inset-0 overflow-hidden rounded-xl border bg-muted bg-cover bg-center"
          style={floorplanUrl ? { backgroundImage: `url(${floorplanUrl})` } : undefined}
        >
          {rooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={(event) => onRoomPinClick(event, room)}
              className={cn(
                // Note: no `hover-elevate` here — that utility forces
                // `position: relative` (see index.css), which would silently
                // break this button's `absolute` percentage positioning.
                "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border-2 border-white px-3 py-1.5 text-xs font-semibold text-white shadow transition-transform hover:brightness-110 active:brightness-95",
                selectedRoom?.id === room.id && "ring-2 ring-foreground ring-offset-2",
              )}
              style={{ left: `${Number(room.x)}%`, top: `${Number(room.y)}%`, backgroundColor: room.color || "#3b82f6" }}
              data-testid={`marker-room-${room.id}`}
            >
              {room.name}
            </button>
          ))}

          {drawingTool?.overlay}
          {redrawingTool?.overlay}

          {showPlaceholder && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/60 p-6 text-center">
              <h3 className="text-sm font-semibold text-foreground">Upload a floorplan to get started</h3>
              <p className="max-w-xs text-xs text-muted-foreground">
                Add an image, then tap a spot to drop a pin and label the room.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
