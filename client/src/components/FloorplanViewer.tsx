import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import floorplanImage from "@assets/generated_images/Sample_floorplan_blueprint_0c137d7a.png";

interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  phase?: string;
}

const rooms: Room[] = [
  { id: "1", name: "Kitchen", x: 20, y: 30, phase: "Phase 2" },
  { id: "2", name: "Living Room", x: 60, y: 35, phase: "Phase 3" },
  { id: "3", name: "Master Bedroom", x: 75, y: 70, phase: "Phase 1" },
  { id: "4", name: "Bathroom", x: 45, y: 75 },
];

export function FloorplanViewer() {
  const [zoom, setZoom] = useState(1);

  return (
    <Card data-testid="card-floorplan">
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle>Floorplan</CardTitle>
        <div className="flex items-center gap-2">
          <Button 
            variant="outline" 
            size="icon" 
            onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
            data-testid="button-zoom-out"
          >
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="text-sm font-mono min-w-[3rem] text-center">{(zoom * 100).toFixed(0)}%</span>
          <Button 
            variant="outline" 
            size="icon" 
            onClick={() => setZoom(Math.min(2, zoom + 0.25))}
            data-testid="button-zoom-in"
          >
            <ZoomIn className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" data-testid="button-fullscreen">
            <Maximize2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      
      <CardContent>
        <div className="relative w-full aspect-video bg-muted rounded-lg overflow-hidden">
          <div 
            className="transition-transform duration-300"
            style={{ transform: `scale(${zoom})` }}
          >
            <img
              src={floorplanImage}
              alt="Floorplan"
              className="w-full h-full object-contain"
            />
            
            {rooms.map((room) => (
              <div
                key={room.id}
                className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer hover-elevate transition-all"
                style={{ 
                  left: `${room.x}%`, 
                  top: `${room.y}%`,
                }}
                data-testid={`marker-room-${room.id}`}
              >
                <div className="flex flex-col items-center gap-1">
                  <div className="h-3 w-3 rounded-full bg-primary border-2 border-white shadow-lg" />
                  <Badge variant="secondary" className="text-xs whitespace-nowrap shadow-md">
                    {room.name}
                  </Badge>
                  {room.phase && (
                    <Badge variant="outline" className="text-xs whitespace-nowrap">
                      {room.phase}
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
