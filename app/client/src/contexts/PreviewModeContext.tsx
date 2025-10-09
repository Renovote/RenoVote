import { createContext, useContext } from "react";
import type { Phase, Idea, PhaseVisibilityOverride, IdeaVisibilityOverride } from "@shared/drizzle-schema";

interface PreviewModeContextValue {
  inPreviewMode: boolean;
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
