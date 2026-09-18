import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import LandingPage from "@/pages/LandingPage";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import { ShowcaseEditorProvider, type ShowcaseSection } from "@/contexts/ShowcaseEditorContext";
import type { Project } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const sections = {
  vendors: ["overviewTitle", "overviewDescription", "Vendors", "The people behind this renovation"],
  timeline: ["timelineTitle", "timelineDescription", "Explore by Room", "Click on rooms to filter ideas by location"],
  "current-progress": ["currentProgressTitle", "currentProgressDescription", "Current Progress", "Follow the renovation work currently underway"],
  ideas: ["ideasTitle", "ideasDescription", "Renovation Ideas", "Ideas to explore as the renovation takes shape"],
} as const;

export function ShowcaseEditorOverlay({ projectId, onDone }: { projectId: string; onDone?: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [selectedSection, setSelectedSection] = useState<ShowcaseSection | null>("hero");
  const [draft, setDraft] = useState<{ name: string; description: string; showcaseCopy: NonNullable<Project["showcaseCopy"]> } | null>(null);
  const { toast } = useToast();
  const { data: project } = useQuery<Project>({ queryKey: ["/api/projects", projectId] });
  useEffect(() => {
    if (project && !draft) setDraft({ name: project.name, description: project.description ?? "", showcaseCopy: project.showcaseCopy ?? {} });
  }, [project, draft]);
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/projects/${projectId}`, draft),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ predicate: query => String(query.queryKey[0]).startsWith("/api/projects") });
      toast({ title: "Showcase saved" });
      onDone?.();
    },
    onError: () => toast({ title: "Could not save showcase", variant: "destructive" }),
  });
  useEffect(() => {
    rootRef.current?.querySelectorAll<HTMLElement>("[data-showcase-section]").forEach(section => {
      if (section.dataset.showcaseSection === selectedSection) section.setAttribute("data-showcase-selected", "true");
      else section.removeAttribute("data-showcase-selected");
    });
  }, [selectedSection, project]);
  const copyFields = selectedSection && selectedSection in sections ? sections[selectedSection as keyof typeof sections] : null;
  return <ShowcaseEditorProvider value={{ selectedSection, selectSection: setSelectedSection }}>
    <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true, showPrivateContent: true }}>
      <div ref={rootRef} className="showcase-editor-overlay" onClickCapture={event => {
        const target = event.target as HTMLElement;
        if (target.closest(".showcase-inspector")) return;
        const section = target.closest<HTMLElement>("[data-showcase-section]")?.dataset.showcaseSection;
        if (section) { event.preventDefault(); event.stopPropagation(); setSelectedSection(section as ShowcaseSection); }
      }}>
        <LandingPage projectId={projectId} editorOverrides={draft ? { heroTitle: draft.name, heroDescription: draft.description, ...draft.showcaseCopy } : undefined} />
        <aside className="showcase-inspector" aria-label="Section properties">
          <div className="flex flex-col gap-4">
            <h2>Showcase editor</h2>
            <p className="text-sm text-muted-foreground">Select a section to edit its text. Save to keep your draft before publishing.</p>
            {draft && <FieldGroup>
              {selectedSection === "hero" && <>
                <Field><FieldLabel htmlFor="showcase-title">Title</FieldLabel><Input id="showcase-title" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
                <Field><FieldLabel htmlFor="showcase-description">Description</FieldLabel><Textarea id="showcase-description" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></Field>
              </>}
              {copyFields && <>
                <Field><FieldLabel htmlFor="section-title">Heading</FieldLabel><Input id="section-title" value={draft.showcaseCopy[copyFields[0]] ?? copyFields[2]} onChange={e => setDraft({ ...draft, showcaseCopy: { ...draft.showcaseCopy, [copyFields[0]]: e.target.value } })} /></Field>
                <Field><FieldLabel htmlFor="section-description">Description</FieldLabel><Textarea id="section-description" value={draft.showcaseCopy[copyFields[1]] ?? copyFields[3]} onChange={e => setDraft({ ...draft, showcaseCopy: { ...draft.showcaseCopy, [copyFields[1]]: e.target.value } })} /></Field>
              </>}
            </FieldGroup>}
            {selectedSection === "costs" && <p>Manage estimates, actual costs, and item pricing in Budget.</p>}
            <div className="flex flex-wrap gap-2"><Button disabled={!draft?.name.trim() || save.isPending} onClick={() => save.mutate()}>Save showcase</Button><Button variant="outline" disabled={save.isPending} onClick={onDone}>Cancel</Button></div>
          </div>
        </aside>
      </div>
    </PreviewModeContext.Provider>
  </ShowcaseEditorProvider>;
}
