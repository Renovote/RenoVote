import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Upload, X } from "lucide-react";
import { useState, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import type { Phase, FloorplanRoom } from "@shared/schema";

interface AddIdeaDialogProps {
  projectId?: string;
}

export function AddIdeaDialog({ projectId }: AddIdeaDialogProps) {
  const [open, setOpen] = useState(false);
  const [addRoomDialogOpen, setAddRoomDialogOpen] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    estimatedCost: "",
    phaseId: "",
    selectedRooms: [] as string[],
    isPublic: false,
    startDate: "",
    endDate: "",
  });
  const [newRoomName, setNewRoomName] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const { data: phases, isLoading: isPhasesLoading } = useQuery<Phase[]>({
    queryKey: ["/api/projects", projectId, "phases"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/phases`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch phases");
      return response.json();
    },
    enabled: !!projectId,
  });

  const { data: rooms, isLoading: isRoomsLoading } = useQuery<FloorplanRoom[]>({
    queryKey: ["/api/projects", projectId, "floorplan-rooms"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/floorplan-rooms`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch rooms");
      return response.json();
    },
    enabled: !!projectId,
  });

  const createIdeaMutation = useMutation({
    mutationFn: async (data: FormData) => {
      const response = await fetch("/api/ideas", {
        method: "POST",
        credentials: "include",
        body: data,
      });
      if (!response.ok) throw new Error("Failed to create idea");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Idea created",
        description: "Your new idea has been added to the project.",
      });
      setOpen(false);
      setFormData({ 
        title: "", 
        description: "", 
        estimatedCost: "", 
        phaseId: "",
        selectedRooms: [],
        isPublic: false,
        startDate: "",
        endDate: "",
      });
      setImage(null);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to create idea. Please try again.",
      });
    },
  });

  const addRoomMutation = useMutation({
    mutationFn: async (name: string) => {
      const response = await fetch("/api/floorplan-rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          name,
          x: "50",
          y: "50",
        }),
      });
      if (!response.ok) throw new Error("Failed to add room");
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "floorplan-rooms"] });
      toast({
        title: "Room added",
        description: "The room has been added to your project.",
      });
      setFormData(prev => ({ 
        ...prev, 
        selectedRooms: [...prev.selectedRooms, data.name] 
      }));
      setNewRoomName("");
      setAddRoomDialogOpen(false);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to add room. Please try again.",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!projectId) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "No project selected.",
      });
      return;
    }

    if (!formData.phaseId) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please select a phase.",
      });
      return;
    }

    const data = new FormData();
    data.append("projectId", projectId);
    data.append("phaseId", formData.phaseId);
    data.append("title", formData.title);
    data.append("description", formData.description);
    data.append("estimatedCost", formData.estimatedCost || "0");
    data.append("status", "pending");
    data.append("rooms", JSON.stringify(formData.selectedRooms));
    data.append("isPublic", String(formData.isPublic));
    data.append("startDate", formData.startDate || "");
    data.append("endDate", formData.endDate || "");
    
    if (image) {
      data.append("image", image);
    }

    createIdeaMutation.mutate(data);
  };

  const handleImageClick = () => {
    fileInputRef.current?.click();
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImage(file);
    }
  };

  const handleAddRoom = (roomName: string) => {
    if (!formData.selectedRooms.includes(roomName)) {
      setFormData(prev => ({
        ...prev,
        selectedRooms: [...prev.selectedRooms, roomName]
      }));
    }
  };

  const handleRemoveRoom = (roomName: string) => {
    setFormData(prev => ({
      ...prev,
      selectedRooms: prev.selectedRooms.filter(r => r !== roomName)
    }));
  };

  const handleCreateNewRoom = () => {
    if (newRoomName.trim()) {
      addRoomMutation.mutate(newRoomName.trim());
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button data-testid="button-add-idea">
            <Plus className="h-4 w-4 mr-2" />
            Add Idea
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-[525px]">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>Add New Idea</DialogTitle>
              <DialogDescription>
                Add a new renovation idea to your project. Include photos and details.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="phase">Phase *</Label>
                <Select
                  value={formData.phaseId}
                  onValueChange={(value) => setFormData({ ...formData, phaseId: value })}
                  required
                >
                  <SelectTrigger id="phase" data-testid="select-idea-phase">
                    <SelectValue placeholder="Select a phase" />
                  </SelectTrigger>
                  <SelectContent>
                    {isPhasesLoading ? (
                      <SelectItem value="loading" disabled>
                        Loading phases...
                      </SelectItem>
                    ) : phases && phases.length > 0 ? (
                      phases.map((phase) => (
                        <SelectItem key={phase.id} value={phase.id}>
                          {phase.name}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="no-phases" disabled>
                        No phases available
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="title">Title *</Label>
                <Input
                  id="title"
                  placeholder="e.g., Modern Kitchen Remodel"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                  data-testid="input-idea-title"
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Describe your renovation idea..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                  data-testid="input-idea-description"
                />
              </div>

              <div className="space-y-2">
                <Label>Image</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageChange}
                />
                <div 
                  className="border-2 border-dashed border-border rounded-lg p-6 text-center hover-elevate cursor-pointer transition-all"
                  onClick={handleImageClick}
                >
                  <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">
                    {image ? image.name : "Click to upload or drag and drop"}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="cost">Estimated Cost</Label>
                <Input
                  id="cost"
                  type="number"
                  placeholder="25000"
                  value={formData.estimatedCost}
                  onChange={(e) => setFormData({ ...formData, estimatedCost: e.target.value })}
                  data-testid="input-idea-cost"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="startDate">Start Date</Label>
                  <Input
                    id="startDate"
                    type="date"
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    data-testid="input-idea-start-date"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endDate">End Date</Label>
                  <Input
                    id="endDate"
                    type="date"
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                    data-testid="input-idea-end-date"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="space-y-0.5">
                  <Label htmlFor="idea-public">Make Public</Label>
                  <p className="text-sm text-muted-foreground">
                    Publish this idea to your public showcase
                  </p>
                </div>
                <Switch
                  id="idea-public"
                  checked={formData.isPublic}
                  onCheckedChange={(checked) => setFormData({ ...formData, isPublic: checked })}
                  data-testid="switch-idea-public"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Rooms</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddRoomDialogOpen(true)}
                    data-testid="button-add-room-inline"
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    Add Room
                  </Button>
                </div>
                
                {rooms && rooms.length > 0 && (
                  <Select
                    value=""
                    onValueChange={handleAddRoom}
                  >
                    <SelectTrigger data-testid="select-idea-room">
                      <SelectValue placeholder="Select rooms" />
                    </SelectTrigger>
                    <SelectContent>
                      {rooms.map((room) => (
                        <SelectItem key={room.id} value={room.name}>
                          {room.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {formData.selectedRooms.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {formData.selectedRooms.map((room) => (
                      <Badge key={room} variant="secondary" className="gap-1">
                        {room}
                        <X 
                          className="h-3 w-3 cursor-pointer" 
                          onClick={() => handleRemoveRoom(room)}
                        />
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button 
                type="submit" 
                disabled={createIdeaMutation.isPending}
                data-testid="button-submit-idea"
              >
                {createIdeaMutation.isPending ? "Adding..." : "Add Idea"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={addRoomDialogOpen} onOpenChange={setAddRoomDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Add New Room</DialogTitle>
            <DialogDescription>
              Create a new room to organize your ideas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="room-name">Room Name *</Label>
              <Input
                id="room-name"
                placeholder="e.g., Kitchen"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                onKeyPress={(e) => e.key === "Enter" && handleCreateNewRoom()}
                data-testid="input-new-room-name"
              />
            </div>
          </div>
          <DialogFooter>
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => {
                setAddRoomDialogOpen(false);
                setNewRoomName("");
              }}
            >
              Cancel
            </Button>
            <Button 
              type="button"
              onClick={handleCreateNewRoom}
              disabled={!newRoomName.trim() || addRoomMutation.isPending}
              data-testid="button-submit-new-room"
            >
              {addRoomMutation.isPending ? "Adding..." : "Add Room"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
