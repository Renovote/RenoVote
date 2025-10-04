import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, type Status } from "./StatusBadge";
import { ProgressBar } from "./ProgressBar";
import { MoreVertical, DollarSign, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

interface PhaseCardProps {
  id?: string;
  projectId?: string;
  title: string;
  status: Status;
  progress: number;
  estimatedCost: number;
  actualCost: number;
  description?: string;
  onClick?: () => void;
}

export function PhaseCard({ 
  id,
  projectId,
  title, 
  status, 
  progress, 
  estimatedCost, 
  actualCost,
  description,
  onClick
}: PhaseCardProps) {
  const isOverBudget = actualCost > estimatedCost;
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const { toast } = useToast();

  const deletePhaseMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/phases/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      toast({
        title: "Phase deleted",
        description: "The phase has been removed from your project.",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to delete phase. Please try again.",
      });
    },
  });

  const handleDelete = () => {
    deletePhaseMutation.mutate();
    setShowDeleteAlert(false);
  };

  return (
    <>
      <Card 
        className={`hover-elevate transition-all ${onClick ? 'cursor-pointer' : ''}`}
        onClick={onClick}
        data-testid={`card-phase-${id || title.toLowerCase().replace(/\s+/g, '-')}`}
      >
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
          <div className="flex-1 space-y-1">
            <CardTitle className="text-xl">{title}</CardTitle>
            {description && (
              <p className="text-sm text-muted-foreground">{description}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={status} />
            {id && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    onClick={(e) => e.stopPropagation()}
                    data-testid="button-phase-menu"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem 
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowDeleteAlert(true);
                    }}
                    className="text-destructive focus:text-destructive"
                    data-testid="button-delete-phase"
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete Phase
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </CardHeader>
      
      <CardContent className="space-y-4">
        <div>
          <div className="flex justify-between text-sm mb-2">
            <span className="text-muted-foreground">Progress</span>
            <span className="font-semibold">{progress}%</span>
          </div>
          <ProgressBar value={progress} />
        </div>
        
        <div className="flex items-center justify-between pt-2 border-t">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <div className="text-sm">
              <span className="text-muted-foreground">Budget: </span>
              <span className="font-mono font-semibold" data-testid="text-estimated-cost">
                ${estimatedCost.toLocaleString()}
              </span>
            </div>
          </div>
          
          <div className="text-sm">
            <span className="text-muted-foreground">Spent: </span>
            <span 
              className={`font-mono font-semibold ${isOverBudget ? 'text-destructive' : 'text-chart-3'}`}
              data-testid="text-actual-cost"
            >
              ${actualCost.toLocaleString()}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>

    <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Phase</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete "{title}"? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleDelete}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
  );
}
