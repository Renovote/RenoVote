import { createContext, useContext } from "react";

export type ShowcaseSection = "hero" | "overview" | "timeline" | "ideas" | "footer";
type ShowcaseEditorValue = { selectedSection: ShowcaseSection | null; selectSection: (section: ShowcaseSection) => void };
const Context = createContext<ShowcaseEditorValue | null>(null);
export const ShowcaseEditorProvider = Context.Provider;
export function useShowcaseEditor() { return useContext(Context); }
