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
import { Plus, Upload } from "lucide-react";
import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface AddIdeaDialogProps {
  projectId?: string;
}

export function AddIdeaDialog({ projectId }: AddIdeaDialogProps) {
  const [open, setOpen] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    estimatedCost: "",
    rooms: "",
  });
  const [image, setImage] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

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
      toast({
        title: "Idea created",
        description: "Your new idea has been added to the project.",
      });
      setOpen(false);
      setFormData({ title: "", description: "", estimatedCost: "", rooms: "" });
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

    const data = new FormData();
    data.append("projectId", projectId);
    data.append("title", formData.title);
    data.append("description", formData.description);
    data.append("estimatedCost", formData.estimatedCost || "0");
    data.append("status", "pending");
    
    const roomsArray = formData.rooms.split(",").map(r => r.trim()).filter(r => r);
    data.append("rooms", JSON.stringify(roomsArray));
    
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

  return (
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
              <Label htmlFor="title">Title</Label>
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

            <div className="grid grid-cols-2 gap-4">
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
              
              <div className="space-y-2">
                <Label htmlFor="rooms">Rooms</Label>
                <Input
                  id="rooms"
                  placeholder="Kitchen, Dining"
                  value={formData.rooms}
                  onChange={(e) => setFormData({ ...formData, rooms: e.target.value })}
                  data-testid="input-idea-rooms"
                />
              </div>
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
  );
}
