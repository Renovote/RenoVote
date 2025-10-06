import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Settings, Upload, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import LandingPage from "@/pages/LandingPage";
import type { Phase, Idea, PhaseVisibilityOverride, IdeaVisibilityOverride, ProjectVisibilitySettings } from "@shared/schema";
import { ItemVisibilitySettings } from "./ItemVisibilitySettings";
import { SettingsPanel } from "./SettingsPanel";
import { PublishDialog } from "./PublishDialog";
import { VersionHistory } from "./VersionHistory";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

interface PublishPreviewOverlayProps {
  projectId?: string;
  phases?: Phase[];
  ideas?: Idea[];
}

export function PublishPreviewOverlay({ projectId, phases, ideas }: PublishPreviewOverlayProps) {
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [editingItem, setEditingItem] = useState<{
    type: "phase" | "idea";
    item: Phase | Idea;
    override: PhaseVisibilityOverride | IdeaVisibilityOverride | null;
  } | null>(null);

  const { data: visibilitySettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", projectId, "visibility-settings"],
    enabled: !!projectId,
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
    <div className={`${fullScreen ? 'fixed inset-0 z-50' : 'relative w-full h-full'} bg-background`}>
      {/* Floating control buttons */}
      <div className="fixed top-4 right-4 z-[100] flex gap-2">
        <Button
          variant="secondary"
          size="icon"
          onClick={() => setFullScreen(!fullScreen)}
          data-testid="button-toggle-fullscreen"
          className="shadow-lg"
        >
          {fullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </Button>

        <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
          <SheetTrigger asChild>
            <Button
              variant="secondary"
              size="icon"
              data-testid="button-open-settings"
              className="shadow-lg"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent className="w-96 overflow-auto">
            <SheetHeader>
              <SheetTitle>Public Showcase Settings</SheetTitle>
            </SheetHeader>
            
            <div className="space-y-4 mt-6">
              <Button
                onClick={() => {
                  setPublishDialogOpen(true);
                  setSettingsOpen(false);
                }}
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
          </SheetContent>
        </Sheet>
      </div>

      {/* Preview content */}
      <div className="w-full h-full overflow-auto">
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
  );
}
