import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ZoomIn, ZoomOut, Maximize2, Upload, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { FloorplanRoom, Project } from "@shared/schema";
import floorplanImage from "@assets/generated_images/Sample_floorplan_blueprint_0c137d7a.png";

interface FloorplanViewerProps {
  projectId?: string;
  onRoomClick?: (roomName: string) => void;
}

export function FloorplanViewer({ projectId, onRoomClick }: FloorplanViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [addingRoom, setAddingRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [clickPosition, setClickPosition] = useState<{ x: number; y: number } | null>(null);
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
    mutationFn: async (data: { name: string; x: number; y: number }) => {
      const response = await fetch("/api/floorplan-rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          name: data.name,
          x: String(data.x),
          y: String(data.y),
        }),
      });
      if (!response.ok) throw new Error("Failed to add room");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      toast({
        title: "Room added",
        description: "Room marker has been added to the floorplan.",
      });
      setNewRoomName("");
      setClickPosition(null);
      setAddingRoom(false);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to add room marker. Please try again.",
      });
    },
  });

  const handleFloorplanClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!addingRoom || !imageRef.current) return;
    
    const rect = imageRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    
    setClickPosition({ x, y });
  };

  const handleAddRoom = () => {
    if (clickPosition && newRoomName.trim()) {
      addRoomMutation.mutate({
        name: newRoomName.trim(),
        x: clickPosition.x,
        y: clickPosition.y,
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadFloorplanMutation.mutate(file);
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
            onClick={() => {
              setAddingRoom(!addingRoom);
              setClickPosition(null);
              setNewRoomName("");
            }}
            data-testid="button-add-room"
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Room
          </Button>
        </div>
      </CardHeader>
      
      <CardContent>
        {addingRoom && (
          <div className="mb-4 p-4 bg-muted rounded-lg">
            <p className="text-sm text-muted-foreground mb-3">
              {clickPosition ? "Enter room name:" : "Click on the floorplan to place a room marker"}
            </p>
            {clickPosition && (
              <div className="flex gap-2">
                <Input
                  placeholder="e.g., Kitchen"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  onKeyPress={(e) => e.key === "Enter" && handleAddRoom()}
                  data-testid="input-room-name"
                />
                <Button onClick={handleAddRoom} disabled={!newRoomName.trim()} data-testid="button-confirm-room">
                  Add
                </Button>
                <Button variant="outline" onClick={() => { setClickPosition(null); setNewRoomName(""); }}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        )}

        <div 
          ref={imageRef}
          className={`relative w-full aspect-video bg-muted rounded-lg overflow-hidden ${addingRoom ? 'cursor-crosshair' : ''}`}
          onClick={handleFloorplanClick}
        >
          <div 
            className="transition-transform duration-300"
            style={{ transform: `scale(${zoom})` }}
          >
            <img
              src={floorplanUrl}
              alt="Floorplan"
              className="w-full h-full object-contain"
            />
            
            {rooms && rooms.map((room) => (
              <div
                key={room.id}
                className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer hover-elevate active-elevate-2 transition-all"
                style={{ 
                  left: `${room.x}%`, 
                  top: `${room.y}%`,
                }}
                onClick={(e) => {
                  if (onRoomClick) {
                    e.stopPropagation();
                    onRoomClick(room.name);
                  }
                }}
                data-testid={`marker-room-${room.id}`}
              >
                <div className="flex flex-col items-center gap-1">
                  <div className="h-3 w-3 rounded-full bg-primary border-2 border-white shadow-lg" />
                  <Badge variant="secondary" className="text-xs whitespace-nowrap shadow-md">
                    {room.name}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
