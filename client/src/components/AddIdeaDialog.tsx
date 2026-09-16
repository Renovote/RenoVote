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
import { useState, useRef, type ReactNode, type ComponentProps } from "react";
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
import type { FloorplanRoom, Task } from "@contracts/models";
import type { FloorplanSummary } from "@/types/floorplan";

interface AddIdeaDialogProps {
  projectId?: string;
  trigger?: ReactNode;
  buttonProps?: ComponentProps<typeof Button>;
}

export function AddIdeaDialog({ projectId, trigger, buttonProps }: AddIdeaDialogProps) {
  const [open, setOpen] = useState(false);
  const [addRoomDialogOpen, setAddRoomDialogOpen] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    estimatedCost: "",
    selectedRooms: [] as string[],
    taskId: "",
    isPublic: false,
    verified: false,
    startDate: "",
    endDate: "",
  });
  const [newRoomName, setNewRoomName] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [scrapedImageUrls, setScrapedImageUrls] = useState<string[]>([]);
  const [urlToScrape, setUrlToScrape] = useState("");
  const [lastAttemptedUrl, setLastAttemptedUrl] = useState<string | null>(null);
  const [isScrapingUrl, setIsScrapingUrl] = useState(false);
  const [scrapedFeaturedItem, setScrapedFeaturedItem] = useState<{ sourceUrl: string; name: string; description?: string; imageUrl?: string; retailerName?: string; observedPrice?: string; currency?: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const { data: floorplanSummary, isLoading: isRoomsLoading } = useQuery<FloorplanSummary>({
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
  const rooms = floorplanSummary?.rooms ?? [];

  const { data: tasks } = useQuery<Task[]>({
    queryKey: ["/api/projects", projectId, "tasks"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/tasks`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch tasks");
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
    onSuccess: async (idea) => {
      if (scrapedFeaturedItem) {
        await fetch(`/api/ideas/${idea.id}/featured-items`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...scrapedFeaturedItem, taskId: formData.taskId || null, isPublic: formData.isPublic, scrapedAt: new Date().toISOString() }),
        });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "featured-items"] });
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
        selectedRooms: [],
        taskId: "",
        isPublic: false,
        verified: false,
        startDate: "",
        endDate: "",
      });
      setImages([]);
      setScrapedImageUrls([]);
      setUrlToScrape("");
      setScrapedFeaturedItem(null);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to create idea. Please try again.",
      });
    },
  });

  const handleScrapeUrl = async () => {
    if (!urlToScrape.trim()) {
      toast({
        variant: "destructive",
        title: "URL required",
        description: "Please enter a URL to scrape.",
      });
      return;
    }

    setIsScrapingUrl(true);
    setLastAttemptedUrl(urlToScrape.trim());

    try {
      const response = await fetch("/api/scrape-url", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlToScrape }),
      });

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        const message = errorBody?.message || (response.status === 401
          ? "Please sign in again to import product details."
          : "The product page could not be read automatically.");
        // Keep the URL so the user can still save it as a featured item and
        // enter the product details manually.
        setScrapedFeaturedItem({ sourceUrl: urlToScrape.trim(), name: "Featured product" });
        toast({ title: "Details need manual entry", description: `${message} You can still save the link and fill in the details below.`, variant: "default" });
        return;
      }

      const data = await response.json();

      setFormData((prev) => ({
        ...prev,
        title: data.title || prev.title,
        description: data.description || prev.description,
      }));

      if (data.imageUrl) {
        setScrapedImageUrls(prev => [...prev, data.imageUrl]);
      }
      setScrapedFeaturedItem({
        sourceUrl: urlToScrape.trim(),
        name: data.title || "Featured product",
        description: data.description || undefined,
        imageUrl: data.imageUrl || undefined,
        retailerName: data.retailerName || undefined,
        observedPrice: data.price || undefined,
        currency: data.currency || "USD",
      });

      toast({
        title: "URL scraped successfully",
        description: "Title, description, and image have been extracted.",
      });
    } catch (error) {
      setScrapedFeaturedItem({ sourceUrl: urlToScrape.trim(), name: "Featured product" });
      toast({ title: "Details need manual entry", description: "The product page could not be read automatically. You can still save the link and enter the details manually." });
    } finally {
      setIsScrapingUrl(false);
    }
  };

  const addRoomMutation = useMutation({
    mutationFn: async (name: string) => {
      const addressId = floorplanSummary?.addressId;
      if (!addressId) throw new Error("Missing address context");

      const payload: Record<string, unknown> = {
        addressId,
        name,
        x: "50",
        y: "50",
      };

      if (floorplanSummary?.scope === "project" && projectId) {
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

    if (!formData.title) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please enter a title.",
      });
      return;
    }

    const data = new FormData();
    data.append("projectId", projectId);
    data.append("title", formData.title);
    data.append("description", formData.description);
    data.append("estimatedCost", formData.estimatedCost || "0");
    data.append("status", "pending");
    data.append("verified", String(formData.verified));
    data.append("isPublic", String(formData.isPublic));
    data.append("startDate", formData.startDate || "");
    data.append("endDate", formData.endDate || "");
    
    if (formData.taskId) {
      data.append("taskId", formData.taskId);
    }
    
    // Append all uploaded images
    images.forEach((img) => {
      data.append("images", img);
    });
    
    // Append first scraped image URL if any
    if (scrapedImageUrls.length > 0) {
      data.append("imageUrl", scrapedImageUrls[0]);
    }

    createIdeaMutation.mutate(data);
  };

  const handleImageClick = () => {
    fileInputRef.current?.click();
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      setImages(prev => [...prev, ...Array.from(files)]);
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
          {trigger ?? (
            <Button data-testid="button-add-idea" {...buttonProps}>
              <Plus className="h-4 w-4 mr-2" />
              Add Idea
            </Button>
          )}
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
                <Label htmlFor="url">Import from URL (optional)</Label>
                <div className="flex gap-2">
                  <Input
                    id="url"
                    type="url"
                    placeholder="https://example.com/product"
                    value={urlToScrape}
                    onChange={(e) => setUrlToScrape(e.target.value)}
                    data-testid="input-scrape-url"
                  />
                  <Button
                    type="button"
                    onClick={handleScrapeUrl}
                    disabled={isScrapingUrl || !urlToScrape.trim() || lastAttemptedUrl === urlToScrape.trim()}
                    data-testid="button-scrape-url"
                  >
                    {isScrapingUrl ? "Scraping..." : "Import"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Paste a product URL to create a featured item and prefill the idea
                </p>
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
                <Label>Images (multiple)</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleImageChange}
                />
                
                {/* Display existing images */}
                {(images.length > 0 || scrapedImageUrls.length > 0) && (
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    {scrapedImageUrls.map((url, index) => (
                      <div key={`scraped-${index}`} className="relative">
                        <img 
                          src={url} 
                          alt={`Scraped ${index + 1}`} 
                          className="w-full h-32 object-cover rounded-lg"
                        />
                        <Button
                          type="button"
                          variant="destructive"
                          size="icon"
                          className="absolute top-1 right-1 h-6 w-6"
                          onClick={() => setScrapedImageUrls(prev => prev.filter((_, i) => i !== index))}
                          data-testid={`button-remove-scraped-${index}`}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                    {images.map((file, index) => (
                      <div key={`file-${index}`} className="relative">
                        <img 
                          src={URL.createObjectURL(file)} 
                          alt={file.name} 
                          className="w-full h-32 object-cover rounded-lg"
                        />
                        <Button
                          type="button"
                          variant="destructive"
                          size="icon"
                          className="absolute top-1 right-1 h-6 w-6"
                          onClick={() => setImages(prev => prev.filter((_, i) => i !== index))}
                          data-testid={`button-remove-image-${index}`}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                
                {/* Upload button */}
                <div 
                  className="border-2 border-dashed border-border rounded-lg p-6 text-center hover-elevate cursor-pointer transition-all"
                  onClick={handleImageClick}
                >
                  <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">
                    Click to upload images (multiple allowed)
                  </p>
                  {(images.length > 0 || scrapedImageUrls.length > 0) && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {images.length + scrapedImageUrls.length} image(s) selected
                    </p>
                  )}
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

              {tasks && tasks.length > 0 && (
                <div className="space-y-2">
                  <Label htmlFor="task">Assign to Task (optional)</Label>
                  <Select value={formData.taskId || "_none"} onValueChange={(value) => setFormData({ ...formData, taskId: value === "_none" ? "" : value })}>
                    <SelectTrigger id="task" data-testid="select-idea-task">
                      <SelectValue placeholder="Select a task" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">No Task</SelectItem>
                      {tasks.map((task) => (
                        <SelectItem key={task.id} value={task.id}>
                          {task.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="space-y-0.5">
                  <Label htmlFor="idea-verified">Mark as Verified</Label>
                  <p className="text-sm text-muted-foreground">
                    Verified ideas can be added to tasks for execution
                  </p>
                </div>
                <Switch
                  id="idea-verified"
                  checked={formData.verified}
                  onCheckedChange={(checked) => setFormData({ ...formData, verified: checked })}
                  data-testid="switch-idea-verified"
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
