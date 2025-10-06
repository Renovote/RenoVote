import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ZoomIn, ZoomOut, Maximize2, Upload, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { FloorplanRoom, Project } from "@shared/schema";
import { PolygonDrawingTool } from "@/components/PolygonDrawingTool";
import floorplanImage from "@assets/generated_images/Sample_floorplan_blueprint_0c137d7a.png";

interface FloorplanViewerProps {
  projectId?: string;
  onRoomClick?: (roomName: string) => void;
}

interface Point {
  x: number;
  y: number;
}

export function FloorplanViewer({ projectId, onRoomClick }: FloorplanViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [addingRoom, setAddingRoom] = useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const imageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const { data: project } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    enabled: !!projectId,
  });

  const { data: rooms } = useQuery<FloorplanRoom[]>({
    queryKey: ["/api/projects", projectId, "floorplan-rooms"],
    enabled: !!projectId,
  });

  const uploadFloorplanMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("floorplan", file);
      const response = await fetch("/api/upload/floorplan", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!response.ok) throw new Error("Upload failed");
      return response.json();
    },
    onSuccess: async (data) => {
      if (!projectId) return;
      const response = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ floorplanUrl: data.url }),
      });
      if (response.ok) {
        queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
        toast({
          title: "Floorplan uploaded",
          description: "Your floorplan has been uploaded successfully.",
        });
        setUploadDialogOpen(false);
      }
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to upload floorplan. Please try again.",
      });
    },
  });

  const addRoomMutation = useMutation({
    mutationFn: async (data: { name: string; polygon: Point[]; color: string }) => {
      // Calculate centroid for x, y
      const centroidX = data.polygon.reduce((sum, p) => sum + p.x, 0) / data.polygon.length;
      const centroidY = data.polygon.reduce((sum, p) => sum + p.y, 0) / data.polygon.length;
      
      const response = await fetch("/api/floorplan-rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          name: data.name,
          x: String(centroidX),
          y: String(centroidY),
          polygon: data.polygon,
          color: data.color,
        }),
      });
      if (!response.ok) throw new Error("Failed to add room");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      toast({
        title: "Room added",
        description: "Room has been added to the floorplan.",
      });
      setAddingRoom(false);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to add room. Please try again.",
      });
    },
  });

  const handleRoomComplete = (points: Point[], name: string, color: string) => {
    addRoomMutation.mutate({ name, polygon: points, color });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadFloorplanMutation.mutate(file);
    }
  };

  const handleRoomPolygonClick = (e: React.MouseEvent, room: FloorplanRoom) => {
    if (onRoomClick) {
      e.stopPropagation();
      onRoomClick(room.name);
    }
  };

  const floorplanUrl = project?.floorplanUrl || floorplanImage;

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
          
          <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" data-testid="button-upload-floorplan">
                <Upload className="h-4 w-4 mr-2" />
                Upload
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Upload Floorplan</DialogTitle>
                <DialogDescription>
                  Upload a new floorplan image for your project.
                </DialogDescription>
              </DialogHeader>
              <div className="py-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Choose File
                </Button>
              </div>
            </DialogContent>
          </Dialog>

          <Button 
            variant={addingRoom ? "default" : "outline"}
            size="sm"
            onClick={() => setAddingRoom(!addingRoom)}
            data-testid="button-add-room"
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Room
          </Button>
        </div>
      </CardHeader>
      
      <CardContent>
        <div 
          ref={imageRef}
          className="relative w-full aspect-video bg-muted rounded-lg overflow-hidden"
        >
          <div 
            className="transition-transform duration-300"
            style={{ transform: `scale(${zoom})` }}
          >
            {/* SVG Container with floorplan image */}
            <svg 
              viewBox="0 0 100 100" 
              preserveAspectRatio="xMidYMid meet"
              className="w-full h-full"
            >
              {/* Embed the floorplan image */}
              <image
                href={floorplanUrl}
                x="0"
                y="0"
                width="100"
                height="100"
                preserveAspectRatio="xMidYMid slice"
              />
              
              {/* Render room polygons */}
              {rooms && rooms.map((room) => {
                const polygon = room.polygon as Point[] | null;
                if (!polygon || polygon.length < 3) {
                  // Fallback for old point-based rooms
                  return (
                    <g key={room.id}>
                      <circle
                        cx={Number(room.x)}
                        cy={Number(room.y)}
                        r="1.5"
                        fill={room.color || "#3b82f6"}
                        stroke="white"
                        strokeWidth="0.3"
                        className="cursor-pointer hover-elevate"
                        onClick={(e) => handleRoomPolygonClick(e as any, room)}
                        data-testid={`marker-room-${room.id}`}
                      />
                      <text
                        x={Number(room.x)}
                        y={Number(room.y) - 2}
                        textAnchor="middle"
                        className="text-xs fill-foreground pointer-events-none"
                        fontSize="2"
                      >
                        {room.name}
                      </text>
                    </g>
                  );
                }
                
                return (
                  <g key={room.id}>
                    <polygon
                      points={polygon.map(p => `${p.x},${p.y}`).join(' ')}
                      fill={room.color || "#3b82f6"}
                      fillOpacity="0.3"
                      stroke={room.color || "#3b82f6"}
                      strokeWidth="0.5"
                      className="cursor-pointer transition-all hover:fill-opacity-50"
                      onClick={(e) => handleRoomPolygonClick(e as any, room)}
                      data-testid={`polygon-room-${room.id}`}
                    />
                    <text
                      x={Number(room.x)}
                      y={Number(room.y)}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="fill-foreground pointer-events-none font-semibold"
                      fontSize="2.5"
                    >
                      {room.name}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Drawing tool overlay */}
            {addingRoom && (
              <PolygonDrawingTool
                imageRef={imageRef}
                onComplete={handleRoomComplete}
                onCancel={() => setAddingRoom(false)}
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
