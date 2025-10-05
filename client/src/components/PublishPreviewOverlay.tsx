import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { X, Eye, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import LandingPage from "@/pages/LandingPage";
import type { Phase, Idea, PhaseVisibilityOverride, IdeaVisibilityOverride, ProjectVisibilitySettings } from "@shared/schema";
import { ItemVisibilitySettings } from "./ItemVisibilitySettings";
import { SettingsPanel } from "./SettingsPanel";
import { PublishDialog } from "./PublishDialog";
import { VersionHistory } from "./VersionHistory";

interface PublishPreviewOverlayProps {
  projectId?: string;
  phases?: Phase[];
  ideas?: Idea[];
}

export function PublishPreviewOverlay({ projectId, phases, ideas }: PublishPreviewOverlayProps) {
  const [open, setOpen] = useState(false);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<{
    type: "phase" | "idea";
    item: Phase | Idea;
    override: PhaseVisibilityOverride | IdeaVisibilityOverride | null;
  } | null>(null);

  const { data: visibilitySettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", projectId, "visibility-settings"],
    enabled: !!projectId && open,
  });

  const handleEditPhase = (phase: Phase, override?: PhaseVisibilityOverride | null) => {
    setEditingItem({
      type: "phase",
      item: phase,
      override: override || null,
    });
  };

  const handleEditIdea = (idea: Idea, override?: IdeaVisibilityOverride | null) => {
    setEditingItem({
      type: "idea",
      item: idea,
      override: override || null,
    });
  };

  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        variant="default"
        size="lg"
        className="gap-2"
        data-testid="button-open-preview"
      >
        <Eye className="h-5 w-5" />
        Preview Public Showcase
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 bg-background">
      {/* Top bar */}
      <div className="flex items-center justify-between border-b px-4 h-14">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">Publish Preview</h2>
          <span className="text-sm text-muted-foreground">
            This is how your public showcase will appear
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setOpen(false)}
          data-testid="button-close-preview"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

          {/* Main content: split view */}
          <div className="flex h-[calc(100vh-3.5rem)]">
            {/* Left: Preview */}
            <div className="flex-1 overflow-auto border-r">
              <PreviewModeContext.Provider
                value={{
                  inPreviewMode: true,
                  onEditPhase: handleEditPhase,
                  onEditIdea: handleEditIdea,
                }}
              >
                <LandingPage />
              </PreviewModeContext.Provider>
            </div>

            {/* Right: Settings and Publishing */}
            <div className="w-96 overflow-auto p-4 space-y-4">
              <Button
                onClick={() => setPublishDialogOpen(true)}
                variant="default"
                className="w-full gap-2"
                data-testid="button-publish"
              >
                <Upload className="h-4 w-4" />
                Publish Changes
              </Button>

              <VersionHistory projectId={projectId!} />
              
              <SettingsPanel projectId={projectId} visibilitySettings={visibilitySettings} />
            </div>
          </div>

          {/* Item editing drawer */}
          {editingItem && (
            <ItemVisibilitySettings
              open={!!editingItem}
              onClose={() => setEditingItem(null)}
              type={editingItem.type}
              item={editingItem.item}
              override={editingItem.override}
              projectId={projectId}
            />
          )}

          {/* Publish dialog */}
          <PublishDialog
            projectId={projectId!}
            open={publishDialogOpen}
            onOpenChange={setPublishDialogOpen}
          />
        </div>
      )}
    </>
  );
}
