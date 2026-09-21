import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Point {
  x: number;
  y: number;
}

interface PinDrawingToolProps {
  imageRef: React.RefObject<HTMLDivElement>;
  onComplete: (point: Point, name: string, color: string) => void;
  onCancel: () => void;
  enabled?: boolean;
  skipNaming?: boolean; // Skip name/color input and complete immediately (used when repositioning)
  initialColor?: string; // Color to use when placing the pin (for repositioning existing rooms)
}

export const ROOM_COLORS = [
  { name: "Blue", value: "#3b82f6" },
  { name: "Green", value: "#22c55e" },
  { name: "Yellow", value: "#eab308" },
  { name: "Red", value: "#ef4444" },
  { name: "Purple", value: "#a855f7" },
  { name: "Pink", value: "#ec4899" },
  { name: "Orange", value: "#f97316" },
  { name: "Teal", value: "#14b8a6" },
];

export function usePinDrawingTool({ imageRef, onComplete, onCancel, enabled = true, skipNaming = false, initialColor }: PinDrawingToolProps) {
  const [point, setPoint] = useState<Point | null>(null);
  const [roomName, setRoomName] = useState("");
  const [selectedColor, setSelectedColor] = useState(initialColor || ROOM_COLORS[0].value);
  const [isNamingRoom, setIsNamingRoom] = useState(false);

  useEffect(() => {
    if (initialColor) {
      setSelectedColor(initialColor);
    }
  }, [initialColor]);

  // Reset state when disabled/enabled to start fresh
  if (!enabled) {
    if (point) {
      setPoint(null);
      setRoomName("");
      setIsNamingRoom(false);
    }
    return null;
  }

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isNamingRoom) return;

    const rect = imageRef.current?.getBoundingClientRect();
    if (!rect) return;

    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const next = { x, y };
    setPoint(next);

    if (skipNaming) {
      onComplete(next, "", selectedColor);
      setPoint(null);
      return;
    }

    setIsNamingRoom(true);
  };

  const handleComplete = () => {
    if (!point) return;
    if (!roomName.trim()) {
      alert("Please enter a room name");
      return;
    }
    onComplete(point, roomName.trim(), selectedColor);
    setPoint(null);
    setRoomName("");
    setIsNamingRoom(false);
  };

  const handleCancel = () => {
    setPoint(null);
    setRoomName("");
    setIsNamingRoom(false);
    onCancel();
  };

  const controlPanel = (
    <div className="mb-4 space-y-3 rounded-lg bg-muted p-4">
      {!isNamingRoom ? (
        <>
          <p className="text-sm text-muted-foreground">
            Tap anywhere on the floorplan to drop a pin for the new room.
          </p>
          <Button variant="outline" onClick={onCancel} data-testid="button-cancel-add-room">
            Cancel
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Name your room and choose a color
          </p>
          <div className="space-y-3">
            <Input
              placeholder="e.g., Kitchen"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleComplete()}
              autoFocus
              data-testid="input-room-name"
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Color:</span>
              {ROOM_COLORS.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  className={`h-8 w-8 rounded-md border-2 transition-all ${
                    selectedColor === color.value ? "border-foreground scale-110" : "border-border"
                  }`}
                  style={{ backgroundColor: color.value }}
                  onClick={() => setSelectedColor(color.value)}
                  title={color.name}
                  data-testid={`button-color-${color.name.toLowerCase()}`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={handleComplete}
                disabled={!roomName.trim()}
                data-testid="button-save-room"
              >
                Save Room
              </Button>
              <Button variant="outline" onClick={handleCancel}>
                Cancel
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );

  const overlay = (
    <div
      className="absolute inset-0 cursor-crosshair"
      onClick={handleImageClick}
      style={{ pointerEvents: isNamingRoom ? "none" : "auto" }}
    >
      {point && (
        <span
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
          style={{
            left: `${point.x}%`,
            top: `${point.y}%`,
            width: 18,
            height: 18,
            backgroundColor: selectedColor,
          }}
        />
      )}
    </div>
  );

  return { controlPanel, overlay };
}
