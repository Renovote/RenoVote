import { useState } from "react";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import LandingPage from "@/pages/LandingPage";
import type { Phase, Idea, PhaseVisibilityOverride, IdeaVisibilityOverride } from "@shared/drizzle-schema";
import { ItemVisibilitySettings } from "./ItemVisibilitySettings";

interface PublishPreviewOverlayProps {
  projectId?: string;
  phases?: Phase[];
  ideas?: Idea[];
}

export function PublishPreviewOverlay({ projectId, phases, ideas }: PublishPreviewOverlayProps) {
  const [editingItem, setEditingItem] = useState<{
    type: "phase" | "idea";
    item: Phase | Idea;
    override: PhaseVisibilityOverride | IdeaVisibilityOverride | null;
  } | null>(null);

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
    <div className="relative w-full h-full bg-background">
      {/* Preview content */}
      <div className="w-full h-full overflow-auto">
        <PreviewModeContext.Provider
          value={{
            inPreviewMode: true,
            onEditPhase: handleEditPhase,
            onEditIdea: handleEditIdea,
          }}
        >
          <LandingPage projectId={projectId} />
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
    </div>
  );
}
