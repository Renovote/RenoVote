import { createContext, useContext } from "react";

import type { showcaseSections } from "@contracts/showcase";
export type ShowcaseSection = typeof showcaseSections[number];
type ShowcaseEditorValue = { selectedSection: ShowcaseSection | null; selectSection: (section: ShowcaseSection) => void };
const Context = createContext<ShowcaseEditorValue | null>(null);
export const ShowcaseEditorProvider = Context.Provider;
export function useShowcaseEditor() { return useContext(Context); }
