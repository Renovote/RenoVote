import LandingPage from "@/pages/LandingPage";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { refreshPublishedShowcase } from "@/lib/showcaseCache";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { DEMO_PUBLISHED_TOAST, DemoPublishNotice } from "@/components/DemoPublishNotice";
import { Loader2 } from "lucide-react";

interface PublishDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ChangesSummary { totalChanges: number; }

export function PublishDialog({ projectId, open, onOpenChange }: PublishDialogProps) {
  const [description, setDescription] = useState("");
  const { toast } = useToast();
  const { features } = useAuth();

  const { data: changes, isLoading: loadingChanges } = useQuery<ChangesSummary>({
    queryKey: ["/api/projects", projectId, "changes-summary"],
    enabled: open,
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest(
        "POST",
        `/api/projects/${projectId}/publish`,
        { description: description.trim() || undefined }
      );
    },
    onSuccess: async () => {
      await refreshPublishedShowcase(projectId);
      // In the demo nothing a visitor publishes reaches the public showcase.
      toast(
        features.demo
          ? DEMO_PUBLISHED_TOAST
          : { title: "Published successfully", description: "Your changes are now live on the public showcase." },
      );
      setDescription("");
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast({
        title: "Publish failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handlePublish = () => {
    publishMutation.mutate();
  };

  const hasChanges = (changes?.totalChanges ?? 0) > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[1100px] max-h-[90dvh] overflow-y-auto" data-testid="dialog-publish">
        <DialogHeader>
          <DialogTitle>Publish Changes</DialogTitle>
          <DialogDescription>
            Review your changes before publishing to the public showcase.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {features.demo && <DemoPublishNotice />}
          <div className="h-[55dvh] overflow-y-auto rounded-md border" data-testid="publish-showcase-preview">
            <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true }}>
              <LandingPage projectId={projectId} />
            </PreviewModeContext.Provider>
          </div>

          {hasChanges && (
            <FieldGroup><Field>
              <FieldLabel htmlFor="version-description">Version Description (Optional)</FieldLabel>
              <Textarea
                id="version-description"
                data-testid="input-description"
                placeholder="Describe what changed in this version..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </Field></FieldGroup>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            data-testid="button-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={handlePublish}
            disabled={loadingChanges || !hasChanges || publishMutation.isPending}
            data-testid="button-publish"
          >
            {publishMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Publishing...
              </>
            ) : (
              "Publish Now"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
