import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { FloorplanRoom } from "@contracts/models";
import type { FloorplanAsset } from "@/types/floorplan";
import { usePolygonDrawingTool, ROOM_COLORS } from "@/components/PolygonDrawingTool";
import { FloorplanHeader } from "@/components/floorplan/FloorplanHeader";
import { FloorplanCanvas } from "@/components/floorplan/FloorplanCanvas";
import { RoomList } from "@/components/floorplan/RoomList";
import { RoomEditorDialog } from "@/components/floorplan/RoomEditorDialog";
import { RoomDeleteDialog } from "@/components/floorplan/RoomDeleteDialog";
import { FloorplanSwitchDialog } from "@/components/floorplan/FloorplanSwitchDialog";
import { FloorplanUploadDialog } from "@/components/floorplan/FloorplanUploadDialog";
import { useFloorplanAssets, useFloorplanData } from "@/components/floorplan/hooks";

interface FloorplanViewerProps {
  projectId?: string;
  onRoomClick?: (roomName: string) => void;
}

interface Point {
  x: number;
  y: number;
}

export function FloorplanViewer({ projectId, onRoomClick }: FloorplanViewerProps) {
  const {
    resolvedRooms,
    floorplanScope,
    addressId,
    effectiveFloorplanUrl,
    addressRoomCount,
    projectRoomCount,
    scopeLabel,
    scopeDescription,
    projectOverrideFloorplanUrl,
    addressDefaultFloorplanUrl,
    currentAddressName,
  } = useFloorplanData(projectId);

  const { data: floorplanAssets, isLoading: loadingFloorplanAssets, refreshAssets } = useFloorplanAssets(addressId);

  const [addingRoom, setAddingRoom] = useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [applyToAddress, setApplyToAddress] = useState(false);
  const [promoteAsDefault, setPromoteAsDefault] = useState(false);
  const [floorplanLabel, setFloorplanLabel] = useState("");
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [switchDialogOpen, setSwitchDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ scope: "project" | "address"; assetId: string } | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<FloorplanAsset | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<FloorplanRoom | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState(ROOM_COLORS[0].value);
  const [redrawingRoom, setRedrawingRoom] = useState(false);
  const [newPolygon, setNewPolygon] = useState<Point[] | null>(null);
  const [currentZoom, setCurrentZoom] = useState(1);
  const imageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { toast } = useToast();

  const canMutateProject = Boolean(projectId && addressId);

  const resetUploadState = () => {
    setApplyToAddress(false);
    setPromoteAsDefault(false);
    setFloorplanLabel("");
    setPendingUploadFile(null);
  };

  const handleUploadDialogOpenChange = (open: boolean) => {
    setUploadDialogOpen(open);
    if (open) {
      resetUploadState();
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

  const invalidateFloorplanData = () => {
    if (projectId) {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
    }
    queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
    if (addressId) {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses", addressId, "floorplans"] });
    }
    refreshAssets();
  };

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

      if (!projectId) {
        return data;
      }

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
      invalidateFloorplanData();
      toast({
        title: "Floorplan uploaded",
        description: "Your floorplan has been uploaded successfully.",
      });
      handleUploadDialogOpenChange(false);
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to upload floorplan. Please try again.",
      });
    },
  });

  const applyAssetMutation = useMutation({
    mutationFn: async ({ scope, asset }: { scope: "project" | "address"; asset: FloorplanAsset }) => {
      if (!projectId) {
        throw new Error("Missing project context");
      }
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
      invalidateFloorplanData();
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
      invalidateFloorplanData();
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
      if (!addressId) throw new Error("Missing address context");
      const centroidX = data.polygon.reduce((sum, point) => sum + point.x, 0) / data.polygon.length;
      const centroidY = data.polygon.reduce((sum, point) => sum + point.y, 0) / data.polygon.length;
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
      invalidateFloorplanData();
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
      const payload: Record<string, unknown> = {
        name: data.name,
        color: data.color,
      };
      if (data.polygon && data.polygon.length > 0) {
        const centroidX = data.polygon.reduce((sum, point) => sum + point.x, 0) / data.polygon.length;
        const centroidY = data.polygon.reduce((sum, point) => sum + point.y, 0) / data.polygon.length;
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
      invalidateFloorplanData();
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
      invalidateFloorplanData();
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

  const handleRoomPolygonClick = (
    event: React.MouseEvent<SVGPolygonElement | SVGCircleElement, MouseEvent>,
    room: FloorplanRoom,
  ) => {
    event.stopPropagation();
    if (onRoomClick && !addingRoom) {
      onRoomClick(room.name);
    }
  };

  const handleEditRoom = (room: FloorplanRoom) => {
    setSelectedRoom(room);
    setEditName(room.name);
    setEditColor(room.color || ROOM_COLORS[0].value);
    setNewPolygon(null);
    setRedrawingRoom(false);
    setEditDialogOpen(true);
  };

  const handleDeleteRoom = (room: FloorplanRoom) => {
    setSelectedRoom(room);
    setDeleteDialogOpen(true);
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

  const handleApplyAsset = (scope: "project" | "address", asset: FloorplanAsset) => {
    setPendingAction({ scope, assetId: asset.id });
    applyAssetMutation.mutate({ scope, asset });
  };

  const drawingTool = usePolygonDrawingTool({
    imageRef,
    onComplete: handleRoomComplete,
    onCancel: () => setAddingRoom(false),
    zoom: currentZoom,
    enabled: addingRoom,
    svgRef,
  });

  const handleRedrawPolygonComplete = (points: Point[], _name: string, _color: string) => {
    setNewPolygon(points);
    setRedrawingRoom(false);
    setEditDialogOpen(true);
  };

  const handleCancelRedraw = () => {
    setRedrawingRoom(false);
    setNewPolygon(null);
    if (selectedRoom) {
      setEditDialogOpen(true);
    }
  };

  const redrawingTool = usePolygonDrawingTool({
    imageRef,
    onComplete: handleRedrawPolygonComplete,
    onCancel: handleCancelRedraw,
    zoom: currentZoom,
    enabled: redrawingRoom,
    skipNaming: true,
    initialColor: editColor,
    svgRef,
  });

  const handleStartRedraw = () => {
    setRedrawingRoom(true);
    setEditDialogOpen(false);
  };

  const floorplanUrl = effectiveFloorplanUrl;

  return (
    <section
      className="flex h-full flex-1 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm"
      data-testid="card-floorplan"
    >
      <div className="border-b px-4 py-5 sm:px-6">
        <FloorplanHeader
          scopeLabel={scopeLabel}
          scopeDescription={scopeDescription}
          floorplanScope={floorplanScope}
          addressRoomCount={addressRoomCount}
          projectRoomCount={projectRoomCount}
          onSwitchClick={() => handleSwitchDialogOpenChange(true)}
          onUploadClick={() => handleUploadDialogOpenChange(true)}
          onToggleAddRoom={() => setAddingRoom((value) => !value)}
          addingRoom={addingRoom}
          canSwitch={canMutateProject}
          canUpload={Boolean(addressId)}
          canAddRoom={Boolean(projectId && addressId && !addRoomMutation.isPending)}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:flex-row lg:overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden">
          <p className="mb-4 text-sm text-muted-foreground">
            {floorplanScope === "address"
              ? "Changes here update the shared floorplan for this address."
              : `This project overrides the shared floorplan. (${addressRoomCount} shared rooms available as reference.)`}
          </p>
          <FloorplanCanvas
            className="flex-1"
            floorplanUrl={floorplanUrl}
            rooms={resolvedRooms}
            selectedRoom={selectedRoom}
            drawingTool={drawingTool}
            redrawingTool={redrawingTool}
            currentZoom={currentZoom}
            onZoomChange={setCurrentZoom}
            imageRef={imageRef}
            svgRef={svgRef}
            onRoomPolygonClick={handleRoomPolygonClick}
          />
        </div>
        <aside className="flex w-full flex-col gap-4 rounded-xl border bg-background/60 p-4 lg:w-80 lg:shrink-0 lg:overflow-y-auto">
          <div>
            <h3 className="text-sm font-semibold">Rooms</h3>
            <p className="text-xs text-muted-foreground">
              Select a room to edit or delete, or start drawing a new one.
            </p>
          </div>
          <RoomList
            rooms={resolvedRooms}
            onEdit={handleEditRoom}
            onDelete={handleDeleteRoom}
            className="flex-1 overflow-y-auto"
            emptyMessage="No rooms have been drawn yet. Use Add Room to start mapping your floorplan."
          />
        </aside>
      </div>

      <FloorplanSwitchDialog
        open={switchDialogOpen}
        onOpenChange={handleSwitchDialogOpenChange}
        assets={floorplanAssets}
        loading={loadingFloorplanAssets}
        currentAddressName={currentAddressName}
        effectiveFloorplanUrl={effectiveFloorplanUrl}
        addressDefaultFloorplanUrl={addressDefaultFloorplanUrl}
        projectOverrideFloorplanUrl={projectOverrideFloorplanUrl}
        canApplyProject={Boolean(projectId)}
        onApplyAsset={handleApplyAsset}
        applyAssetPending={applyAssetMutation.isPending}
        pendingAction={pendingAction}
        onRequestDelete={setAssetToDelete}
        deleteCandidate={assetToDelete}
        onConfirmDelete={() => assetToDelete && deleteFloorplanAssetMutation.mutate(assetToDelete.id)}
        deletePending={deleteFloorplanAssetMutation.isPending}
      />

      <FloorplanUploadDialog
        open={uploadDialogOpen}
        onOpenChange={handleUploadDialogOpenChange}
        currentAddressName={currentAddressName}
        selectedFile={pendingUploadFile}
        onFileChange={setPendingUploadFile}
        label={floorplanLabel}
        onLabelChange={setFloorplanLabel}
        applyToAddress={applyToAddress}
        onApplyToAddressChange={setApplyToAddress}
        promoteAsDefault={promoteAsDefault}
        onPromoteAsDefaultChange={setPromoteAsDefault}
        onSubmit={() =>
          pendingUploadFile &&
          uploadFloorplanMutation.mutate({
            file: pendingUploadFile,
            scope: applyToAddress ? "address" : "project",
            promoteAddressDefault: promoteAsDefault,
            label: floorplanLabel.trim(),
          })
        }
        isSubmitting={uploadFloorplanMutation.isPending}
        canSubmit={Boolean(pendingUploadFile && addressId)}
      />

      <RoomEditorDialog
        open={editDialogOpen}
        name={editName}
        color={editColor}
        onNameChange={setEditName}
        onColorChange={setEditColor}
        onStartRedraw={handleStartRedraw}
        onClose={() => setEditDialogOpen(false)}
        onSave={handleSaveEdit}
        isSaving={updateRoomMutation.isPending}
        newPolygonPoints={newPolygon?.length}
      />

      <RoomDeleteDialog
        open={deleteDialogOpen}
        room={selectedRoom}
        isDeleting={deleteRoomMutation.isPending}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={handleConfirmDelete}
      />
    </section>
  );
}
