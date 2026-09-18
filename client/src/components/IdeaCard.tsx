import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { VoteButton } from "./VoteButton";
import { Progress } from "@/components/ui/progress";
import { StatusBadge, type Status } from "./StatusBadge";
import { DollarSign, MapPin, Trash2, Edit, X, Upload, Plus, Globe, Lock, Settings, CheckCircle, Calendar } from "lucide-react";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import type { FeaturedItem, Idea, IdeaVisibilityOverride } from "@contracts/models";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { useToast } from "@/hooks/use-toast";
import type { Phase, FloorplanRoom, Task } from "@contracts/models";
import type { FloorplanSummary } from "@/types/floorplan";
import { FeaturedItemCard } from "./FeaturedItemCard";

interface IdeaCardProps {
  id: string;
  projectId?: string;
  phaseId?: string | null;
  taskId?: string | null;
  title: string;
  description: string;
  imageUrls: string[] | null;
  status: Status;
  votes: number;
  actualCost?: number;
  startDate?: string | null;
  endDate?: string | null;
  rooms?: string[];
  isPublic?: boolean;
  verified?: boolean;
  onRoomClick?: (room: string) => void;
  showPrice?: boolean;
  showDates?: boolean;
  className?: string;
  showVoting?: boolean;
  progress?: number | null;
  contextLabel?: string | null;
  featuredItems?: FeaturedItem[];
}

export function IdeaCard({ 
  id,
  projectId,
  phaseId,
  taskId,
  title, 
  description, 
  imageUrls, 
  status, 
  votes,
  actualCost,
  startDate,
  endDate,
  rooms = [],
  isPublic = false,
  verified = false,
  onRoomClick,
  showPrice = true,
  showDates = true,
  className,
  showVoting = true,
  progress,
  contextLabel,
  featuredItems = [],
}: IdeaCardProps) {
  const editableStatus: Status = status === "in_progress" ? "in-progress" : status;
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [addRoomDialogOpen, setAddRoomDialogOpen] = useState(false);
  const [showTaskDialog, setShowTaskDialog] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(taskId || null);
  const [formData, setFormData] = useState({
    title: title,
    description: description,
    status: editableStatus,
    actualCost: actualCost?.toString() || "",
    startDate: startDate ? new Date(startDate).toISOString().split('T')[0] : "",
    endDate: endDate ? new Date(endDate).toISOString().split('T')[0] : "",
    selectedRooms: rooms,
    isPublic: isPublic,
    verified: verified,
  });
  const [newRoomName, setNewRoomName] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [existingImageUrls, setExistingImageUrls] = useState<string[]>(imageUrls || []);
  const [scrapedImageUrls, setScrapedImageUrls] = useState<string[]>([]);
  const [scrapedImageUrl, setScrapedImageUrl] = useState<string>("");
  const [urlToScrape, setUrlToScrape] = useState("");
  const [isScrapingUrl, setIsScrapingUrl] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { inPreviewMode, onEditIdea } = usePreviewMode();
  
  const { data: visibilityOverride } = useQuery<IdeaVisibilityOverride | null>({
    queryKey: ["/api/ideas", id, "visibility-override"],
    enabled: !!id && inPreviewMode,
  });

  const { data: phases, isLoading: isPhasesLoading } = useQuery<Phase[]>({
    queryKey: ["/api/projects", projectId, "phases"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/phases`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch phases");
      return response.json();
    },
    enabled: !!projectId && showEditDialog,
  });

  const { data: floorplanSummary, isLoading: isRoomsLoading } = useQuery<FloorplanSummary>({
    queryKey: ["/api/projects", projectId, "floorplan-rooms"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/floorplan-rooms`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch rooms");
      return response.json();
    },
    enabled: !!projectId && showEditDialog,
  });
  const floorplanRooms = floorplanSummary?.rooms ?? [];

  const { data: parentPhase } = useQuery<Phase | null>({
    queryKey: ["/api/phases", phaseId],
    queryFn: async () => {
      if (!phaseId) return null;
      const response = await fetch(`/api/phases/${phaseId}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch phase");
      return response.json();
    },
    enabled: !!phaseId && showEditDialog,
  });

  const { data: currentTask } = useQuery<Task | null>({
    queryKey: ["/api/tasks", taskId],
    queryFn: async () => {
      if (!taskId) return null;
      const response = await fetch(`/api/tasks/${taskId}`, {
        credentials: "include",
      });
      if (!response.ok) return null;
      return response.json();
    },
    enabled: !!taskId,
  });

  const { data: availableTasks } = useQuery<Task[]>({
    queryKey: ["/api/projects", projectId, "tasks"],
    queryFn: async () => {
      const response = await fetch(`/api/projects/${projectId}/tasks`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch tasks");
      return response.json();
    },
    enabled: !!projectId && showTaskDialog,
  });

  const deleteIdeaMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/ideas/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Idea deleted",
        description: "The idea has been removed from your project.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to delete idea. Please try again.",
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

    try {
      const response = await fetch("/api/scrape-url", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlToScrape }),
      });

      if (!response.ok) {
        throw new Error("Failed to scrape URL");
      }

      const data = await response.json();

      setFormData((prev) => ({
        ...prev,
        title: data.title || prev.title,
        description: data.description || prev.description,
      }));

      if (data.imageUrl) {
        setScrapedImageUrls([data.imageUrl]);
      }

      toast({
        title: "URL scraped successfully",
        description: "Title, description, and image have been extracted.",
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Scraping failed",
        description: "Unable to extract data from the URL. Please try manually.",
      });
    } finally {
      setIsScrapingUrl(false);
    }
  };

  const updateIdeaMutation = useMutation({
    mutationFn: async (data: FormData) => {
      const response = await fetch(`/api/ideas/${id}`, {
        method: "PATCH",
        credentials: "include",
        body: data,
      });
      if (!response.ok) throw new Error("Failed to update idea");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Idea updated",
        description: "The idea has been updated successfully.",
      });
      setShowEditDialog(false);
      setImage(null);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update idea. Please try again.",
      });
    },
  });

  const updatePhaseMutation = useMutation({
    mutationFn: async (phaseId: string) => {
      return await apiRequest("PATCH", `/api/phases/${phaseId}`, { isPublic: true });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({
        title: "Phase updated",
        description: "The parent phase has been made public.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update parent phase.",
      });
    },
  });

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

  const updateTaskMutation = useMutation({
    mutationFn: async (newTaskId: string | null) => {
      return await apiRequest("PATCH", `/api/ideas/${id}`, { taskId: newTaskId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", selectedTaskId, "ideas"] });
      if (taskId) {
        queryClient.invalidateQueries({ queryKey: ["/api/tasks", taskId, "ideas"] });
      }
      toast({
        title: "Task assignment updated",
        description: "The task has been updated successfully.",
      });
      setShowTaskDialog(false);
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update task assignment.",
      });
    },
  });

  const handleTaskUpdate = () => {
    updateTaskMutation.mutate(selectedTaskId);
  };

  const handleDelete = () => {
    deleteIdeaMutation.mutate();
    setShowDeleteAlert(false);
  };

  const handleEdit = () => {
    setFormData({
      title: title,
      description: description,
      status: editableStatus,
      actualCost: actualCost?.toString() || "",
      startDate: startDate ? new Date(startDate).toISOString().split('T')[0] : "",
      endDate: endDate ? new Date(endDate).toISOString().split('T')[0] : "",
      selectedRooms: rooms,
      isPublic: isPublic,
      verified: verified,
    });
    setImages([]);
    setExistingImageUrls(imageUrls || []);
    setScrapedImageUrls([]);
    setShowEditDialog(true);
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    
    const data = new FormData();
    data.append("title", formData.title);
    data.append("description", formData.description);
    data.append("status", formData.status);
    data.append("actualCost", formData.actualCost || "0");
    data.append("startDate", formData.startDate || "");
    data.append("endDate", formData.endDate || "");
    data.append("rooms", JSON.stringify(formData.selectedRooms));
    data.append("isPublic", formData.isPublic.toString());
    data.append("verified", formData.verified.toString());
    
    // Combine existing URLs and scraped URLs into one array
    const allExistingUrls = [...existingImageUrls, ...scrapedImageUrls];
    
    // Always send existing image URLs (even if empty) to signal which images to keep
    data.append("existingImageUrls", JSON.stringify(allExistingUrls));
    
    // Send new uploaded images
    images.forEach((img) => {
      data.append("images", img);
    });

    // Check if we're marking the idea as public and if the parent phase is private
    const isMarkingPublic = !isPublic && formData.isPublic;
    const hasParentPhase = phaseId && parentPhase;
    const phaseIsPrivate = parentPhase && !parentPhase.isPublic;

    updateIdeaMutation.mutate(data);

    // If marking public and parent phase exists and is private, mark phase as public too
    if (isMarkingPublic && hasParentPhase && phaseIsPrivate) {
      updatePhaseMutation.mutate(phaseId);
    }
  };

  const handleImageClick = () => {
    fileInputRef.current?.click();
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      const totalImages = existingImageUrls.length + images.length + files.length;
      if (totalImages > 5) {
        toast({
          variant: "destructive",
          title: "Too many images",
          description: "You can only have up to 5 images per idea.",
        });
        return;
      }
      setImages(prev => [...prev, ...files]);
    }
  };

  const handleRemoveExistingImage = (url: string) => {
    setExistingImageUrls(prev => prev.filter(u => u !== url));
  };

  const handleRemoveNewImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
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
      <Card className={`overflow-hidden hover-elevate transition-all break-inside-avoid mb-4 ${className ?? ""}`} data-testid={`card-idea-${id}`}>
        <div className="relative aspect-[4/3] overflow-hidden">
          {imageUrls && imageUrls.length > 0 ? (
            <img
              src={resolveAssetUrl(imageUrls[0])}
              alt={title}
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-primary/20 via-accent/20 to-primary/10 flex items-center justify-center">
              <div className="text-center space-y-2">
                <Upload className="h-12 w-12 mx-auto text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground/70">No image</p>
              </div>
            </div>
          )}
          {imageUrls && imageUrls.length > 1 && (
            <Badge className="absolute bottom-3 right-3" variant="secondary">
              +{imageUrls.length - 1} more
            </Badge>
          )}
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
            {projectId && (
                <Badge variant={isPublic ? "default" : "secondary"} className="gap-1">
                  {isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  {isPublic ? "Public" : "Private"}
                </Badge>
            )}
            <StatusBadge status={status} />
            {verified && (
              <Badge variant="default" className="gap-1 bg-green-600 hover:bg-green-700">
                <CheckCircle className="h-3 w-3" />
                Verified
              </Badge>
            )}
          </div>
          {projectId && (
            <div className="absolute top-3 right-3 flex gap-2">
              {inPreviewMode && onEditIdea && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    const idea: Idea = {
                      id,
                      projectId: projectId!,
                      taskId: null,
                      title,
                      description,
                      imageUrls,
                      status,
                      verified,
                      estimatedCost: null,
                      actualCost: actualCost?.toString() || null,
                      isPublic,
                      createdById: "",
                      createdAt: new Date(),
                      updatedAt: new Date(),
                    };
                    onEditIdea(idea, visibilityOverride);
                  }}
                  className="bg-background/80 hover:bg-background"
                  data-testid={`gear-idea-${id}`}
                >
                  <Settings className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="secondary"
                size="icon"
                className="h-8 w-8 opacity-90 hover:opacity-100"
                onClick={handleEdit}
                data-testid={`button-edit-idea-${id}`}
              >
                <Edit className="h-4 w-4" />
              </Button>
              <Button
                variant="destructive"
                size="icon"
                className="h-8 w-8 opacity-90 hover:opacity-100"
                onClick={() => setShowDeleteAlert(true)}
                data-testid={`button-delete-idea-${id}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      
      <CardHeader className="pb-3">
        <h3 className="font-semibold text-lg leading-tight">{title}</h3>
        <p className="text-sm text-muted-foreground whitespace-pre-wrap mt-1">
          {description}
        </p>
      </CardHeader>
      
      <CardContent className="space-y-3 pb-3">
        {contextLabel && <div className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4" /><span>{contextLabel}</span></div>}
        {progress !== undefined && progress !== null && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Progress</span><span className="font-medium text-foreground">{Math.max(0, Math.min(100, progress))}%</span>
            </div>
            <Progress value={Math.max(0, Math.min(100, progress))} />
          </div>
        )}
        {showDates && (startDate || endDate) && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            <span>{startDate ? new Date(startDate).toLocaleDateString() : ""}{startDate && endDate ? " – " : ""}{endDate ? new Date(endDate).toLocaleDateString() : ""}</span>
          </div>
        )}
        {rooms.length > 0 && (
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
            <div className="flex flex-wrap gap-1">
              {rooms.map((room) => (
                <Badge 
                  key={room} 
                  variant="secondary" 
                  className={`text-xs ${onRoomClick ? 'cursor-pointer hover-elevate' : ''}`}
                  onClick={() => onRoomClick?.(room)}
                  data-testid={`badge-room-${room.toLowerCase()}`}
                >
                  {room}
                </Badge>
              ))}
            </div>
          </div>
        )}
        
        {showPrice && actualCost !== undefined && actualCost > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <span className="font-mono font-semibold" data-testid={`text-cost-${id}`}>
              ${actualCost.toLocaleString()}
            </span>
          </div>
        )}

        {featuredItems.length > 0 && (
          <div className="flex flex-col gap-3">
            {featuredItems.map((item) => <FeaturedItemCard key={item.id} item={item} showPrice={showPrice} compact />)}
          </div>
        )}

        {projectId && (
          <div className="flex items-center justify-between pt-2 border-t">
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              {currentTask ? (
                <span className="text-muted-foreground">
                  Task: <span className="font-medium text-foreground">{currentTask.name}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">No task assigned</span>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowTaskDialog(true)}
              data-testid={`button-manage-task-${id}`}
            >
              {currentTask ? 'Change' : 'Assign'} Task
            </Button>
          </div>
        )}
      </CardContent>
      
      {showVoting && <CardFooter className="pt-0">
        <VoteButton
          ideaId={id}
          initialVotes={votes}
          disabled={status === "approved" || status === "rejected"}
        />
      </CardFooter>}
    </Card>

    <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
      <DialogContent className="sm:max-w-[525px]">
        <form onSubmit={handleUpdate}>
          <DialogHeader>
            <DialogTitle>Edit Idea</DialogTitle>
            <DialogDescription>
              Update your renovation idea details.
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
                  data-testid="input-edit-scrape-url"
                />
                <Button
                  type="button"
                  onClick={handleScrapeUrl}
                  disabled={isScrapingUrl || !urlToScrape.trim()}
                  data-testid="button-edit-scrape-url"
                >
                  {isScrapingUrl ? "Scraping..." : "Import"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Paste a URL to automatically extract title, description, and image
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-title">Title</Label>
              <Input
                id="edit-title"
                placeholder="e.g., Modern Kitchen Remodel"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                required
                data-testid="input-edit-idea-title"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="edit-description">Description</Label>
              <Textarea
                id="edit-description"
                placeholder="Describe your renovation idea..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
                data-testid="input-edit-idea-description"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-status">Status</Label>
              <Select
                value={formData.status}
                onValueChange={(value) => setFormData({ ...formData, status: value as Status })}
              >
                <SelectTrigger id="edit-status" data-testid="select-edit-idea-status">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="in-progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Approved and rejected ideas no longer accept votes.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Images (max 5)</Label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleImageChange}
              />
              
              {/* Display existing images */}
              {existingImageUrls.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {existingImageUrls.map((url, idx) => (
                    <div key={url} className="relative group">
                      <img src={resolveAssetUrl(url)} alt={`Existing ${idx + 1}`} className="w-full h-32 object-cover rounded-lg" />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => handleRemoveExistingImage(url)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              
              {/* Display newly uploaded images */}
              {images.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {images.map((file, idx) => (
                    <div key={idx} className="relative group">
                      <img 
                        src={URL.createObjectURL(file)} 
                        alt={`New ${idx + 1}`} 
                        className="w-full h-32 object-cover rounded-lg" 
                      />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => handleRemoveNewImage(idx)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              
              {/* Display scraped images */}
              {scrapedImageUrls.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {scrapedImageUrls.map((url, idx) => (
                    <div key={url} className="relative group">
                      <img 
                        src={resolveAssetUrl(url)} 
                        alt={`Scraped ${idx + 1}`} 
                        className="w-full h-32 object-cover rounded-lg"
                      />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => setScrapedImageUrls(prev => prev.filter((_, i) => i !== idx))}
                        data-testid="button-edit-remove-scraped-image"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              
              {/* Upload button */}
              {(existingImageUrls.length + images.length + scrapedImageUrls.length) < 5 && (
                <div 
                  className="border-2 border-dashed border-border rounded-lg p-6 text-center hover-elevate cursor-pointer transition-all"
                  onClick={handleImageClick}
                >
                  <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">
                    Click to add images ({existingImageUrls.length + images.length + scrapedImageUrls.length}/5)
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-cost">Estimated Cost</Label>
              <Input
                id="edit-cost"
                type="number"
                placeholder="25000"
                value={formData.actualCost}
                onChange={(e) => setFormData({ ...formData, actualCost: e.target.value })}
                data-testid="input-edit-idea-cost"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-start-date">Start Date</Label>
                <Input
                  id="edit-start-date"
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  data-testid="input-edit-idea-start-date"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-end-date">End Date</Label>
                <Input
                  id="edit-end-date"
                  type="date"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  data-testid="input-edit-idea-end-date"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <Label htmlFor="edit-public">Public Visibility</Label>
                <p className="text-sm text-muted-foreground">
                  Make this idea visible on the public showcase
                </p>
              </div>
              <Switch
                id="edit-public"
                checked={formData.isPublic}
                onCheckedChange={(checked) => setFormData({ ...formData, isPublic: checked })}
                data-testid="switch-edit-idea-public"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <Label htmlFor="edit-verified">Verified Idea</Label>
                <p className="text-sm text-muted-foreground">
                  Mark this idea as verified and ready for execution
                </p>
              </div>
              <Switch
                id="edit-verified"
                checked={formData.verified}
                onCheckedChange={(checked) => setFormData({ ...formData, verified: checked })}
                data-testid="switch-edit-idea-verified"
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
                  data-testid="button-add-room-edit-inline"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Add Room
                </Button>
              </div>
              
              {floorplanRooms && floorplanRooms.length > 0 && (
                <Select
                  value=""
                  onValueChange={handleAddRoom}
                >
                  <SelectTrigger data-testid="select-edit-idea-room">
                    <SelectValue placeholder="Select rooms" />
                  </SelectTrigger>
                  <SelectContent>
                    {floorplanRooms.map((room) => (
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
            <Button type="button" variant="outline" onClick={() => setShowEditDialog(false)}>
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={updateIdeaMutation.isPending}
              data-testid="button-submit-edit-idea"
            >
              {updateIdeaMutation.isPending ? "Updating..." : "Update Idea"}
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
            <Label htmlFor="new-room-name">Room Name</Label>
            <Input
              id="new-room-name"
              placeholder="e.g., Kitchen"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              onKeyPress={(e) => e.key === "Enter" && handleCreateNewRoom()}
              data-testid="input-edit-new-room-name"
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
            data-testid="button-submit-edit-new-room"
          >
            {addRoomMutation.isPending ? "Adding..." : "Add Room"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={showTaskDialog} onOpenChange={setShowTaskDialog}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Manage Task Assignment</DialogTitle>
          <DialogDescription>
            Assign this idea to a task or remove the current assignment.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="task-select">Select Task</Label>
            <Select value={selectedTaskId || "_none"} onValueChange={(value) => setSelectedTaskId(value === "_none" ? null : value)}>
              <SelectTrigger id="task-select" data-testid="select-idea-task">
                <SelectValue placeholder="Select a task" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">No Task</SelectItem>
                {availableTasks?.map((task) => {
                  const taskPhase = phases?.find(p => p.id === task.phaseId);
                  return (
                    <SelectItem key={task.id} value={task.id}>
                      {task.name} {taskPhase && `(${taskPhase.name})`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button 
            type="button" 
            variant="outline" 
            onClick={() => {
              setShowTaskDialog(false);
              setSelectedTaskId(taskId || null);
            }}
          >
            Cancel
          </Button>
          <Button 
            type="button"
            onClick={handleTaskUpdate}
            disabled={updateTaskMutation.isPending || selectedTaskId === taskId}
            data-testid="button-confirm-task-assignment"
          >
            {updateTaskMutation.isPending ? "Updating..." : "Update Task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Idea</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete "{title}"? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete-idea">Cancel</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleDelete}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete-idea"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
  );
}
