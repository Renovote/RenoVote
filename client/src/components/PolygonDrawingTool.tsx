import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Point {
  x: number;
  y: number;
}

interface PolygonDrawingToolProps {
  imageRef: React.RefObject<HTMLDivElement>;
  onComplete: (points: Point[], name: string, color: string) => void;
  onCancel: () => void;
  zoom?: number;
  enabled?: boolean;
  skipNaming?: boolean; // Skip name/color input and complete immediately
  initialColor?: string; // Color to use when drawing (for redrawing existing rooms)
  svgRef?: React.RefObject<SVGSVGElement>; // Reference to the SVG for accurate coordinate mapping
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

export function usePolygonDrawingTool({ imageRef, onComplete, onCancel, zoom = 1, enabled = true, skipNaming = false, initialColor, svgRef }: PolygonDrawingToolProps) {
  const [points, setPoints] = useState<Point[]>([]);
  const [roomName, setRoomName] = useState("");
  const [selectedColor, setSelectedColor] = useState(initialColor || ROOM_COLORS[0].value);
  const [isNamingRoom, setIsNamingRoom] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  // Update color when initialColor changes
  useEffect(() => {
    if (initialColor) {
      setSelectedColor(initialColor);
    }
  }, [initialColor]);

  // Reset state when disabled/enabled to start fresh
  if (!enabled) {
    if (points.length > 0) {
      setPoints([]);
      setRoomName("");
      setIsNamingRoom(false);
    }
    return null;
  }

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isNamingRoom) return;
    
    // Use SVG coordinate system if available for accurate mapping
    if (svgRef?.current) {
      const svg = svgRef.current;
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      
      // Transform point from screen space to SVG space
      const svgP = pt.matrixTransform(svg.getScreenCTM()?.inverse());
      
      setPoints([...points, { x: svgP.x, y: svgP.y }]);
    } else {
      // Fallback: use the overlay's bounding rect
      const rect = overlayRef.current?.getBoundingClientRect();
      if (!rect) return;
      
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      
      setPoints([...points, { x, y }]);
    }
  };

  const handleFinishDrawing = () => {
    if (points.length < 3) {
      alert("A room needs at least 3 points to form a shape");
      return;
    }
    
    // If skipNaming is true, complete immediately without asking for name/color
    if (skipNaming) {
      onComplete(points, "", selectedColor);
      // Reset after completing
      setPoints([]);
      setRoomName("");
      setIsNamingRoom(false);
      return;
    }
    
    setIsNamingRoom(true);
  };

  const handleComplete = () => {
    if (!roomName.trim()) {
      alert("Please enter a room name");
      return;
    }
    onComplete(points, roomName.trim(), selectedColor);
    // Reset after completing
    setPoints([]);
    setRoomName("");
    setIsNamingRoom(false);
  };

  const handleUndo = () => {
    setPoints(points.slice(0, -1));
  };

  const handleReset = () => {
    setPoints([]);
    setIsNamingRoom(false);
    setRoomName("");
  };

  const controlPanel = (
    <div className="mb-4 p-4 bg-muted rounded-lg space-y-3">
      {!isNamingRoom ? (
        <>
          <p className="text-sm text-muted-foreground">
            Click on the floorplan to draw the room shape. Need at least 3 points.
          </p>
          <div className="flex gap-2 flex-wrap">
            <Button 
              onClick={handleFinishDrawing} 
              disabled={points.length < 3}
              data-testid="button-finish-drawing"
            >
              Finish Shape ({points.length} points)
            </Button>
            <Button 
              variant="outline" 
              onClick={handleUndo} 
              disabled={points.length === 0}
              data-testid="button-undo-point"
            >
              Undo Last Point
            </Button>
            <Button 
              variant="outline" 
              onClick={handleReset}
              disabled={points.length === 0}
            >
              Reset
            </Button>
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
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
              onKeyPress={(e) => e.key === "Enter" && handleComplete()}
              data-testid="input-room-name"
            />
            <div className="flex gap-2 items-center flex-wrap">
              <span className="text-sm text-muted-foreground">Color:</span>
              {ROOM_COLORS.map((color) => (
                <button
                  key={color.value}
                  className={`w-8 h-8 rounded-md border-2 transition-all ${
                    selectedColor === color.value ? "border-foreground scale-110" : "border-border"
                  }`}
                  style={{ backgroundColor: color.value }}
                  onClick={() => setSelectedColor(color.value)}
                  title={color.name}
                  data-testid={`button-color-${color.name.toLowerCase()}`}
                />
              ))}
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button 
                onClick={handleComplete} 
                disabled={!roomName.trim()}
                data-testid="button-save-room"
              >
                Save Room
              </Button>
              <Button variant="outline" onClick={() => setIsNamingRoom(false)}>
                Back to Drawing
              </Button>
              <Button variant="outline" onClick={() => { handleReset(); onCancel(); }}>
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
      ref={overlayRef}
      className="absolute inset-0 cursor-crosshair" 
      onClick={handleImageClick}
      style={{ pointerEvents: isNamingRoom ? 'none' : 'auto' }}
    >
      <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
        {/* Draw lines between points */}
        {points.map((point, i) => {
          if (i === 0) return null;
          const prevPoint = points[i - 1];
          return (
            <line
              key={i}
              x1={prevPoint.x}
              y1={prevPoint.y}
              x2={point.x}
              y2={point.y}
              stroke={selectedColor}
              strokeWidth="0.5"
              strokeOpacity="0.8"
            />
          );
        })}
        
        {/* Draw closing line if we have at least 3 points */}
        {points.length >= 3 && (
          <line
            x1={points[points.length - 1].x}
            y1={points[points.length - 1].y}
            x2={points[0].x}
            y2={points[0].y}
            stroke={selectedColor}
            strokeWidth="0.5"
            strokeOpacity="0.4"
            strokeDasharray="2,2"
          />
        )}
        
        {/* Draw filled polygon if naming room */}
        {isNamingRoom && points.length >= 3 && (
          <polygon
            points={points.map(p => `${p.x},${p.y}`).join(' ')}
            fill={selectedColor}
            fillOpacity="0.3"
            stroke={selectedColor}
            strokeWidth="0.5"
          />
        )}
        
        {/* Draw points */}
        {points.map((point, i) => (
          <circle
            key={i}
            cx={point.x}
            cy={point.y}
            r="1"
            fill={selectedColor}
            stroke="white"
            strokeWidth="0.3"
            className="pointer-events-none"
          />
        ))}
      </svg>
    </div>
  );

  return { controlPanel, overlay };
}
