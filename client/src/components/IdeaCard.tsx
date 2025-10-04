import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VoteButton } from "./VoteButton";
import { StatusBadge, type Status } from "./StatusBadge";
import { DollarSign, MapPin, Trash2 } from "lucide-react";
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
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface IdeaCardProps {
  id: string;
  projectId?: string;
  title: string;
  description: string;
  imageUrl: string;
  status: Status;
  votes: number;
  estimatedCost?: number;
  rooms?: string[];
  onRoomClick?: (room: string) => void;
}

export function IdeaCard({ 
  id,
  projectId,
  title, 
  description, 
  imageUrl, 
  status, 
  votes,
  estimatedCost,
  rooms = [],
  onRoomClick
}: IdeaCardProps) {
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const { toast } = useToast();

  const deleteIdeaMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/ideas/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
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

  const handleDelete = () => {
    deleteIdeaMutation.mutate();
    setShowDeleteAlert(false);
  };

  return (
    <>
      <Card className="overflow-hidden hover-elevate transition-all break-inside-avoid mb-4" data-testid={`card-idea-${id}`}>
        <div className="relative aspect-[4/3] overflow-hidden">
          <img
            src={imageUrl}
            alt={title}
            className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
          />
          <div className="absolute top-3 left-3">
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
          <div className="absolute top-3 right-3">
            <StatusBadge status={status} />
          </div>
        </div>
      
      <CardHeader className="pb-3">
        <h3 className="font-semibold text-lg leading-tight">{title}</h3>
        <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
          {description}
        </p>
      </CardHeader>
      
      <CardContent className="space-y-3 pb-3">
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
        
        {estimatedCost !== undefined && estimatedCost > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <span className="font-mono font-semibold" data-testid={`text-cost-${id}`}>
              ${estimatedCost.toLocaleString()}
            </span>
          </div>
        )}
      </CardContent>
      
      <CardFooter className="pt-0">
        <VoteButton ideaId={id} initialVotes={votes} />
      </CardFooter>
    </Card>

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
