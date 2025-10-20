import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ZoomIn, ZoomOut, Maximize2, Upload, Plus, Edit2, Trash2, RefreshCcw, Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { FloorplanRoom, Project } from "@shared/drizzle-schema";
import { usePolygonDrawingTool, ROOM_COLORS } from "@/components/PolygonDrawingTool";
import { getSampleAssetUrl } from "@/lib/sampleAssets";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { useAddress } from "@/contexts/AddressContext";
import type { FloorplanSummary, FloorplanAsset } from "@/types/floorplan";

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
  const [applyToAddress, setApplyToAddress] = useState(false);
  const [promoteAsDefault, setPromoteAsDefault] = useState(false);
  const [switchDialogOpen, setSwitchDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ scope: "project" | "address"; assetId: string } | null>(null);
  const [floorplanLabel, setFloorplanLabel] = useState("");
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<FloorplanRoom | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");
  const [redrawingRoom, setRedrawingRoom] = useState(false);
  const [newPolygon, setNewPolygon] = useState<Point[] | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<FloorplanAsset | null>(null);
  const imageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { currentAddress } = useAddress();

  const { data: project } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    enabled: !!projectId,
  });

  const { data: floorplanSummary } = useQuery<FloorplanSummary>({
    queryKey: ["/api/projects", projectId, "floorplan-rooms"],
    enabled: !!projectId,
  });

  const resolvedRooms = floorplanSummary?.rooms ?? [];
  const floorplanScope =
    floorplanSummary?.scope ??
    (project?.useAddressFloorplan ? "address" : "project");
  const addressId =
    floorplanSummary?.addressId ?? project?.addressId ?? currentAddress?.id ?? null;

  const [assetsRefresh, setAssetsRefresh] = useState(0);

  const { data: floorplanAssets, isLoading: loadingFloorplanAssets } = useQuery<FloorplanAsset[]>({
    queryKey: ["/api/addresses", addressId, "floorplans", assetsRefresh],
    enabled: Boolean(addressId),
    queryFn: async () => {
      const response = await fetch(
        `/api/addresses/${addressId}/floorplans?ts=${Date.now()}`,
        {
          credentials: "include",
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          },
        },
      );
      if (!response.ok) {
        throw new Error("Failed to fetch floorplan assets");
      }
      return response.json();
    },
  });

  const effectiveFloorplanUrl =
    floorplanSummary?.effectiveFloorplanUrl ??
    (project?.useAddressFloorplan
      ? currentAddress?.floorplanUrl ?? null
      : project?.floorplanUrl ?? currentAddress?.floorplanUrl ?? null) ??
    getSampleAssetUrl("floorplanBlueprint");
  const addressRoomCount = floorplanSummary?.addressRoomCount ?? 0;
  const projectRoomCount = floorplanSummary?.projectRoomCount ?? 0;
  const isUsingAddressFloorplan = project?.useAddressFloorplan ?? false;
  const projectOverrideFloorplanUrl = !isUsingAddressFloorplan
    ? floorplanSummary?.projectFloorplanUrl ?? project?.floorplanUrl ?? null
    : floorplanSummary?.projectFloorplanUrl ?? null;
  const addressDefaultFloorplanUrl =
    floorplanSummary?.addressFloorplanUrl ?? currentAddress?.floorplanUrl ?? null;
  const scopeLabel = floorplanScope === "address" ? "Address Default" : "Project Override";
  const scopeDescription =
    floorplanScope === "address"
      ? `Viewing the shared floorplan for ${currentAddress?.name ?? "this address"}. Room assignments stay project-specific.`
      : "This project is using its own floorplan image. Room assignments stay project-specific.";

  const uploadFloorplanMutation = useMutation({
    mutationFn: async ({
      file,
      scope,
      promoteAddressDefault,
      label,
    }: {
      file: File;
      scope: "project" | "address";
      promoteAddressDefault: boolean;
      label: string;
    }) => {
      if (!addressId) {
        throw new Error("Address context missing");
      }

      const formData = new FormData();
      formData.append("floorplan", file);
      formData.append("addressId", addressId);
      if (projectId) {
        formData.append("projectId", projectId);
      }
      if (label) {
        formData.append("label", label);
      }

      const response = await fetch("/api/upload/floorplan", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!response.ok) throw new Error("Upload failed");
      const data = await response.json();

      if (!projectId) return data;

      const assetUrl = data.asset?.url ?? data.url;

      const payload: Record<string, unknown> = {
        floorplanScope: scope,
        floorplanUrl: assetUrl,
      };

      if (scope === "address") {
        payload.setAsAddressDefault = true;
      } else {
        payload.useAddressFloorplan = false;
        if (promoteAddressDefault) {
          payload.setAsAddressDefault = true;
        }
      }

      const patchResponse = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!patchResponse.ok) {
        throw new Error("Failed to update project floorplan");
      }

      return data;
    },
    onSuccess: () => {
      if (projectId) {
        queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
        queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      if (addressId) {
        queryClient.invalidateQueries({ queryKey: ["/api/addresses", addressId, "floorplans"] });
      }

      toast({
        title: "Floorplan uploaded",
        description: "Your floorplan has been uploaded successfully.",
      });
      setUploadDialogOpen(false);
      setFloorplanLabel("");
      setPendingUploadFile(null);
      setAssetsRefresh((value) => value + 1);
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to upload floorplan. Please try again.",
      });
    },
  });

  const handleUploadDialogOpenChange = (open: boolean) => {
    setUploadDialogOpen(open);
    if (open) {
      setApplyToAddress(false);
      setPromoteAsDefault(false);
      setFloorplanLabel("");
      setPendingUploadFile(null);
    } else {
      setPromoteAsDefault(false);
      setPendingUploadFile(null);
    }
  };

  const handleSwitchDialogOpenChange = (open: boolean) => {
    setSwitchDialogOpen(open);
    if (!open) {
      setPendingAction(null);
    }
  };

  const applyAssetMutation = useMutation({
    mutationFn: async ({ scope, asset }: { scope: "project" | "address"; asset: FloorplanAsset }) => {
      if (!projectId) throw new Error("Missing project context");

      const payload: Record<string, unknown> = {
        floorplanScope: scope,
        floorplanUrl: asset.url,
      };

      if (scope === "project") {
        payload.useAddressFloorplan = false;
      }
      if (scope === "address") {
        payload.setAsAddressDefault = true;
      }

      const response = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error("Failed to apply floorplan asset");
      }
      return response.json();
    },
    onSuccess: (_data, variables) => {
      if (!projectId) return;
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      if (addressId) {
        queryClient.invalidateQueries({ queryKey: ["/api/addresses", addressId, "floorplans"] });
      }
      toast({
        title: "Floorplan updated",
        description:
          variables.scope === "project"
            ? "This project is now using the selected floorplan."
            : "Selected floorplan is now the address default.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to apply the selected floorplan. Please try again.",
      });
    },
    onSettled: () => {
      setPendingAction(null);
    },
  });

  const handleApplyAsset = (scope: "project" | "address", asset: FloorplanAsset) => {
    setPendingAction({ scope, assetId: asset.id });
    applyAssetMutation.mutate({ scope, asset });
  };

  const deleteFloorplanAssetMutation = useMutation({
    mutationFn: async (assetId: string) => {
      const response = await fetch(`/api/floorplan-assets/${assetId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Failed to delete floorplan asset");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      if (addressId) {
        queryClient.invalidateQueries({ queryKey: ["/api/addresses", addressId, "floorplans"] });
      }
      if (projectId) {
        queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
        queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      }
      setAssetsRefresh((value) => value + 1);
      toast({ title: "Floorplan deleted" });
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Failed to delete floorplan",
        description: error.message ?? "An unexpected error occurred.",
      });
    },
    onSettled: () => {
      setAssetToDelete(null);
    },
  });

  const addRoomMutation = useMutation({
    mutationFn: async (data: { name: string; polygon: Point[]; color: string }) => {
      // Calculate centroid for x, y
      const centroidX = data.polygon.reduce((sum, p) => sum + p.x, 0) / data.polygon.length;
      const centroidY = data.polygon.reduce((sum, p) => sum + p.y, 0) / data.polygon.length;
      if (!addressId) throw new Error("Missing address context");

      const payload: Record<string, unknown> = {
        addressId,
        name: data.name,
        x: String(centroidX),
        y: String(centroidY),
        polygon: data.polygon,
        color: data.color,
      };

      if (floorplanScope === "project" && projectId) {
        payload.projectId = projectId;
      }

      const response = await fetch("/api/floorplan-rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
    if (!addressId) {
      toast({
        variant: "destructive",
        title: "Address required",
        description: "Select an address before editing the floorplan.",
      });
      setAddingRoom(false);
      return;
    }
    addRoomMutation.mutate({ name, polygon: points, color });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setPendingUploadFile(file);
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

  const floorplanUrl = effectiveFloorplanUrl;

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
      <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:space-y-0">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <CardTitle>Floorplan</CardTitle>
            <Badge variant={floorplanScope === "address" ? "secondary" : "outline"}>{scopeLabel}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{scopeDescription}</p>
        </div>
        <div className="flex flex-col items-start gap-3 md:flex-row md:items-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleSwitchDialogOpenChange(true)}
            disabled={!projectId || !addressId}
            data-testid="button-switch-floorplan"
          >
            <RefreshCcw className="h-4 w-4 mr-2" />
            Switch Floorplan
          </Button>
          <Dialog open={switchDialogOpen} onOpenChange={handleSwitchDialogOpenChange}>
            <DialogContent className="max-w-3xl">
              <DialogHeader>
                <DialogTitle>Switch Floorplan</DialogTitle>
                <DialogDescription>
                  Select an existing floorplan uploaded for {currentAddress?.name ?? "this address"}.
                </DialogDescription>
              </DialogHeader>
              {loadingFloorplanAssets ? (
                <div className="py-6 text-sm text-muted-foreground">Loading floorplans…</div>
              ) : floorplanAssets && floorplanAssets.length > 0 ? (
                <div className="space-y-3">
                  {floorplanAssets.map((asset) => {
                    const isAddressDefault = addressDefaultFloorplanUrl === asset.url;
                    const isProjectOverride = projectOverrideFloorplanUrl === asset.url;
                    const isCurrent = effectiveFloorplanUrl === asset.url;
                    const pendingProject =
                      applyAssetMutation.isPending &&
                      pendingAction?.scope === "project" &&
                      pendingAction.assetId === asset.id;
                    const pendingAddress =
                      applyAssetMutation.isPending &&
                      pendingAction?.scope === "address" &&
                      pendingAction.assetId === asset.id;
                    const pendingDelete =
                      deleteFloorplanAssetMutation.isPending && assetToDelete?.id === asset.id;

                    return (
                      <div
                        key={asset.id}
                        className="flex flex-col gap-4 rounded-lg border p-3 sm:flex-row"
                        data-testid={`floorplan-asset-${asset.id}`}
                      >
                        <div className="h-24 w-full overflow-hidden rounded-md border bg-muted sm:h-24 sm:w-40">
                          <img
                            src={asset.url}
                            alt={asset.label ?? "Floorplan"}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium">{asset.label ?? "Floorplan"}</p>
                            {isAddressDefault && (
                              <Badge variant="secondary" className="gap-1">
                                <Star className="h-3 w-3" />
                                Address Default
                              </Badge>
                            )}
                            {isProjectOverride && (
                              <Badge variant="default" className="gap-1">
                                <RefreshCcw className="h-3 w-3" />
                                Project Override
                              </Badge>
                            )}
                            {isCurrent && (
                              <Badge variant="outline" className="gap-1">
                                Current
                              </Badge>
                            )}
                          </div>
                          {asset.createdAt && (
                            <p className="text-xs text-muted-foreground">
                              Uploaded {new Date(asset.createdAt).toLocaleString()}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            {isCurrent ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled
                                data-testid={`button-current-floorplan-${asset.id}`}
                              >
                                Current
                              </Button>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleApplyAsset("project", asset)}
                                disabled={!projectId || applyAssetMutation.isPending}
                                data-testid={`button-switch-floorplan-${asset.id}`}
                              >
                                {pendingProject && (
                                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                )}
                                Switch
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleApplyAsset("address", asset)}
                              disabled={isAddressDefault || !projectId || applyAssetMutation.isPending}
                              data-testid={`button-set-default-floorplan-${asset.id}`}
                            >
                              {pendingAddress && (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              )}
                              Set Default
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => setAssetToDelete(asset)}
                              disabled={pendingDelete}
                              aria-label="Delete floorplan"
                              data-testid={`button-delete-floorplan-${asset.id}`}
                            >
                              {pendingDelete ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </Button>
                            <a
                              href={asset.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-medium underline"
                            >
                              Open in new tab
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-sm text-muted-foreground">
                  No floorplans uploaded for this address yet. Upload a floorplan to get started.
                </div>
              )}
              <DialogFooter className="flex justify-end">
                <Button variant="outline" onClick={() => handleSwitchDialogOpenChange(false)}>
                  Close
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog open={Boolean(assetToDelete)} onOpenChange={(open) => !open && setAssetToDelete(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete Floorplan</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the selected floorplan from the address. Projects using this image will keep the same
                  URL, but it will no longer appear in the switcher.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => assetToDelete && deleteFloorplanAssetMutation.mutate(assetToDelete.id)}
                  disabled={deleteFloorplanAssetMutation.isPending}
                  data-testid="button-confirm-delete-floorplan"
                >
                  {deleteFloorplanAssetMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Dialog open={uploadDialogOpen} onOpenChange={handleUploadDialogOpenChange}>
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
              <div className="py-4 space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadFloorplanMutation.isPending}
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Choose File
                </Button>
                {pendingUploadFile && (
                  <p className="text-xs text-muted-foreground">
                    Selected file: {pendingUploadFile.name}
                  </p>
                )}
                <div className="space-y-2">
                  <label className="text-sm font-medium" htmlFor="floorplan-label">
                    Label (optional)
                  </label>
                  <Input
                    id="floorplan-label"
                    value={floorplanLabel}
                    onChange={(event) => setFloorplanLabel(event.target.value)}
                    placeholder="e.g. Main level layout"
                    disabled={uploadFloorplanMutation.isPending}
                  />
                </div>
                <div className="space-y-4 rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">Apply to all projects at this address</p>
                      <p className="text-xs text-muted-foreground">
                        Replaces the default floorplan for {currentAddress?.name ?? "this address"}.
                      </p>
                    </div>
                    <Switch
                      checked={applyToAddress}
                      onCheckedChange={(checked) => {
                        setApplyToAddress(checked);
                        if (checked) {
                          setPromoteAsDefault(false);
                        }
                      }}
                      disabled={uploadFloorplanMutation.isPending}
                    />
                  </div>
                  {!applyToAddress && (
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Set as default for new projects</p>
                        <p className="text-xs text-muted-foreground">
                          Share this layout with future projects while keeping this override.
                        </p>
                      </div>
                      <Switch
                        checked={promoteAsDefault}
                        onCheckedChange={setPromoteAsDefault}
                        disabled={uploadFloorplanMutation.isPending}
                      />
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleUploadDialogOpenChange(false)}
                    disabled={uploadFloorplanMutation.isPending}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={() =>
                      pendingUploadFile &&
                      uploadFloorplanMutation.mutate({
                        file: pendingUploadFile,
                        scope: applyToAddress ? "address" : "project",
                        promoteAddressDefault: promoteAsDefault,
                        label: floorplanLabel.trim(),
                      })
                    }
                    disabled={
                      !pendingUploadFile || uploadFloorplanMutation.isPending || !addressId
                    }
                  >
                    {uploadFloorplanMutation.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Upload Floorplan
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Button 
            variant={addingRoom ? "default" : "outline"}
            size="sm"
            onClick={() => setAddingRoom(!addingRoom)}
            data-testid="button-add-room"
            disabled={!projectId || !addressId || addRoomMutation.isPending}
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

        <p className="mb-4 text-sm text-muted-foreground">
          {floorplanScope === "address"
            ? "Changes here update the shared floorplan for this address."
            : `This project overrides the shared floorplan. (${addressRoomCount} shared rooms available as reference.)`}
        </p>
        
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
                    {resolvedRooms && resolvedRooms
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
        {resolvedRooms && resolvedRooms.length > 0 && (
          <div className="mt-4 space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">Rooms</h3>
            <div className="grid gap-2">
              {resolvedRooms.map((room) => (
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
