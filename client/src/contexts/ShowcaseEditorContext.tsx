import { createContext, useContext } from "react";

export type ShowcaseSection = "hero" | "vendors" | "costs" | "timeline" | "current-progress" | "ideas" | "footer";
type ShowcaseEditorValue = { selectedSection: ShowcaseSection | null; selectSection: (section: ShowcaseSection) => void };
const Context = createContext<ShowcaseEditorValue | null>(null);
export const ShowcaseEditorProvider = Context.Provider;
export function useShowcaseEditor() { return useContext(Context); }
