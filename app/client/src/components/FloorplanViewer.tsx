import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ZoomIn, ZoomOut, Maximize2, Upload, Plus, Edit2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { FloorplanRoom, Project } from "@shared/drizzle-schema";
import { usePolygonDrawingTool, ROOM_COLORS } from "@/components/PolygonDrawingTool";
import floorplanImage from "@assets/generated_images/Sample_floorplan_blueprint_0c137d7a.png";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";

interface FloorplanViewerProps {
  projectId?: string;
  onRoomClick?: (roomName: string) => void;
}

interface Point {
  x: number;
  y: number;
}

export function FloorplanViewer({ projectId, onRoomClick }: FloorplanViewerProps) {
  const [addingRoom, setAddingRoom] = useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<FloorplanRoom | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");
  const [redrawingRoom, setRedrawingRoom] = useState(false);
  const [newPolygon, setNewPolygon] = useState<Point[] | null>(null);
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

  const updateRoomMutation = useMutation({
    mutationFn: async (data: { id: string; name: string; color: string; polygon?: Point[] }) => {
      const payload: any = {
        name: data.name,
        color: data.color,
      };
      
      // If polygon is provided, calculate new centroid and update coordinates
      if (data.polygon && data.polygon.length > 0) {
        const centroidX = data.polygon.reduce((sum, p) => sum + p.x, 0) / data.polygon.length;
        const centroidY = data.polygon.reduce((sum, p) => sum + p.y, 0) / data.polygon.length;
        payload.x = String(centroidX);
        payload.y = String(centroidY);
        payload.polygon = data.polygon;
      }
      
      const response = await fetch(`/api/floorplan-rooms/${data.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Failed to update room");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      toast({
        title: "Room updated",
        description: "Room has been updated successfully.",
      });
      setEditDialogOpen(false);
      setSelectedRoom(null);
      setRedrawingRoom(false);
      setNewPolygon(null);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update room. Please try again.",
      });
    },
  });

  const deleteRoomMutation = useMutation({
    mutationFn: async (roomId: string) => {
      const response = await fetch(`/api/floorplan-rooms/${roomId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to delete room");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      toast({
        title: "Room deleted",
        description: "Room has been deleted from the floorplan.",
      });
      setDeleteDialogOpen(false);
      setSelectedRoom(null);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to delete room. Please try again.",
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
    e.stopPropagation();
    if (onRoomClick && !addingRoom) {
      onRoomClick(room.name);
    }
  };

  const handleEditRoom = (room: FloorplanRoom) => {
    setSelectedRoom(room);
    setEditName(room.name);
    setEditColor(room.color || "#3b82f6");
    setNewPolygon(null);
    setRedrawingRoom(false);
    setEditDialogOpen(true);
  };

  const handleDeleteRoom = (room: FloorplanRoom) => {
    setSelectedRoom(room);
    setDeleteDialogOpen(true);
  };

  const handleRedrawPolygonComplete = (points: Point[], _name: string, _color: string) => {
    // We only need the points when redrawing - name and color come from the edit form
    setNewPolygon(points);
    setRedrawingRoom(false);
    // Reopen the edit dialog to show the changes
    setEditDialogOpen(true);
  };

  const handleStartRedraw = () => {
    setRedrawingRoom(true);
    setEditDialogOpen(false);
  };

  const handleCancelRedraw = () => {
    setRedrawingRoom(false);
    setNewPolygon(null);
    if (selectedRoom) {
      setEditDialogOpen(true);
    }
  };

  const handleSaveEdit = () => {
    if (selectedRoom && editName.trim()) {
      updateRoomMutation.mutate({
        id: selectedRoom.id,
        name: editName.trim(),
        color: editColor,
        polygon: newPolygon || undefined,
      });
    }
  };

  const handleConfirmDelete = () => {
    if (selectedRoom) {
      deleteRoomMutation.mutate(selectedRoom.id);
    }
  };

  const floorplanUrl = project?.floorplanUrl || floorplanImage;

  const [currentZoom, setCurrentZoom] = useState(1);
  const svgRef = useRef<SVGSVGElement>(null);

  const drawingTool = usePolygonDrawingTool({
    imageRef,
    onComplete: handleRoomComplete,
    onCancel: () => setAddingRoom(false),
    zoom: currentZoom,
    enabled: addingRoom,
    svgRef,
  });

  const redrawingTool = usePolygonDrawingTool({
    imageRef,
    onComplete: handleRedrawPolygonComplete,
    onCancel: handleCancelRedraw,
    zoom: currentZoom,
    enabled: redrawingRoom,
    skipNaming: true, // Skip name/color input when redrawing
    initialColor: editColor, // Use the room's current color
    svgRef,
  });

  return (
    <Card data-testid="card-floorplan">
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle>Floorplan</CardTitle>
        <div className="flex items-center gap-2">
          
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
        {/* Control panel - outside zoom area */}
        {addingRoom && drawingTool?.controlPanel}
        {redrawingRoom && redrawingTool?.controlPanel}
        
        <TransformWrapper
          initialScale={1}
          minScale={0.5}
          maxScale={4}
          wheel={{
            wheelDisabled: false,
            touchPadDisabled: false,
            step: 0.15,
            activationKeys: ['Control', 'Meta']
          }}
          pinch={{
            disabled: false,
            step: 8
          }}
          panning={{
            disabled: currentZoom <= 1,
            velocityDisabled: false,
            lockAxisX: false,
            lockAxisY: false
          }}
          doubleClick={{ 
            disabled: false,
            mode: "zoomIn" 
          }}
          alignmentAnimation={{ 
            disabled: false,
            sizeX: 0,
            sizeY: 0
          }}
          velocityAnimation={{
            disabled: false,
            sensitivity: 1,
            animationTime: 400
          }}
          limitToBounds={true}
          centerOnInit={false}
          disablePadding={false}
          onTransformed={(ref, state) => {
            setCurrentZoom(state.scale);
          }}
        >
          {({ zoomIn, zoomOut, resetTransform, centerView }) => (
            <>
              {/* Zoom Controls */}
              <div className="flex items-center gap-2 mb-4">
                <Button 
                  variant="outline" 
                  size="icon" 
                  onClick={() => zoomOut()}
                  data-testid="button-zoom-out"
                >
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <span className="text-sm font-mono min-w-[3rem] text-center">
                  {Math.round(currentZoom * 100)}%
                </span>
                <Button 
                  variant="outline" 
                  size="icon" 
                  onClick={() => zoomIn()}
                  data-testid="button-zoom-in"
                >
                  <ZoomIn className="h-4 w-4" />
                </Button>
                <Button 
                  variant="outline" 
                  size="icon" 
                  onClick={() => {
                    resetTransform();
                    centerView();
                  }}
                  data-testid="button-reset-zoom"
                >
                  <Maximize2 className="h-4 w-4" />
                </Button>
                <span className="text-xs text-muted-foreground ml-2 hidden sm:inline">
                  {currentZoom > 1 ? 'Drag to pan' : 'Ctrl+scroll to zoom'}
                </span>
              </div>

              <div 
                ref={imageRef}
                className="relative w-full bg-muted rounded-lg overflow-hidden"
                style={{ 
                  aspectRatio: '1',
                  maxHeight: '90vh',
                  cursor: currentZoom > 1 ? 'grab' : 'default',
                  touchAction: 'none'
                }}
              >
                <TransformComponent
                  wrapperClass="w-full h-full"
                  contentClass="w-full h-full"
                  wrapperStyle={{
                    cursor: currentZoom > 1 ? 'grab' : 'default',
                  }}
                >
                  {/* SVG Container with floorplan image */}
                  <svg 
                    ref={svgRef}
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
                      preserveAspectRatio="xMidYMid meet"
                    />
                    
                    {/* Render room polygons */}
                    {rooms && rooms
                      .filter(room => {
                        // Hide the room being edited when redrawing
                        if (redrawingRoom && selectedRoom && room.id === selectedRoom.id) {
                          return false;
                        }
                        return true;
                      })
                      .map((room) => {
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

                  {/* Drawing tool overlay - inside zoom area */}
                  {drawingTool?.overlay}
                  {redrawingTool?.overlay}
                </TransformComponent>
              </div>
            </>
          )}
        </TransformWrapper>

        {/* Room List */}
        {rooms && rooms.length > 0 && (
          <div className="mt-4 space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">Rooms</h3>
            <div className="grid gap-2">
              {rooms.map((room) => (
                <div 
                  key={room.id} 
                  className="flex items-center justify-between p-2 rounded-md border"
                  data-testid={`room-item-${room.id}`}
                >
                  <div className="flex items-center gap-2">
                    <div 
                      className="w-4 h-4 rounded" 
                      style={{ backgroundColor: room.color || "#3b82f6" }}
                    />
                    <span className="text-sm font-medium">{room.name}</span>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleEditRoom(room)}
                      data-testid={`button-edit-room-${room.id}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteRoom(room)}
                      data-testid={`button-delete-room-${room.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      {/* Edit Room Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Room</DialogTitle>
            <DialogDescription>
              Update the room name and color.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Room Name</label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="e.g., Kitchen"
                data-testid="input-edit-room-name"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Color</label>
              <div className="flex gap-2">
                {ROOM_COLORS.map((color) => (
                  <button
                    key={color.value}
                    className={`w-8 h-8 rounded-md border-2 transition-all ${
                      editColor === color.value ? "border-foreground scale-110" : "border-border"
                    }`}
                    style={{ backgroundColor: color.value }}
                    onClick={() => setEditColor(color.value)}
                    title={color.name}
                    data-testid={`button-edit-color-${color.name.toLowerCase()}`}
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
                onClick={handleStartRedraw}
                data-testid="button-redraw-polygon"
              >
                <Edit2 className="h-4 w-4 mr-2" />
                {newPolygon ? "Redraw Polygon Again" : "Redraw Polygon"}
              </Button>
              {newPolygon && (
                <p className="text-xs text-muted-foreground">
                  New polygon drawn ({newPolygon.length} points). Save to apply changes.
                </p>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setEditDialogOpen(false)}
              data-testid="button-cancel-edit"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveEdit}
              disabled={!editName.trim() || updateRoomMutation.isPending}
              data-testid="button-save-edit"
            >
              {updateRoomMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Room Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Room</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{selectedRoom?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              data-testid="button-confirm-delete"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteRoomMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
