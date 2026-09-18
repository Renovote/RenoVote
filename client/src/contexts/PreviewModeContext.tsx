import { createContext, useContext } from "react";
import type { Phase, Idea, PhaseVisibilityOverride, IdeaVisibilityOverride } from "@contracts/models";

interface PreviewModeContextValue {
  inPreviewMode: boolean;
  embeddedPreview?: boolean;
  /** Admin previews can inspect unpublished content; publish previews cannot. */
  showPrivateContent?: boolean;
  onEditPhase?: (phase: Phase, override?: PhaseVisibilityOverride | null) => void;
  onEditIdea?: (idea: Idea, override?: IdeaVisibilityOverride | null) => void;
}

const PreviewModeContext = createContext<PreviewModeContextValue>({
  inPreviewMode: false,
});

export function usePreviewMode() {
  return useContext(PreviewModeContext);
}

export { PreviewModeContext };
