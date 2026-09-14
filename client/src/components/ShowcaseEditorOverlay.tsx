import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import LandingPage from "@/pages/LandingPage";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import { ShowcaseEditorProvider, type ShowcaseSection } from "@/contexts/ShowcaseEditorContext";
import type { ProjectVisibilitySettings } from "@contracts/models";

export function ShowcaseEditorOverlay({ projectId }: { projectId: string }) {
  const [selectedSection, setSelectedSection] = useState<ShowcaseSection | null>(null);
  const [heroTitle, setHeroTitle] = useState("");
  const [heroDescription, setHeroDescription] = useState("");
  const [sectionCopy, setSectionCopy] = useState({ overviewTitle: "", overviewDescription: "", timelineTitle: "", timelineDescription: "", ideasTitle: "", ideasDescription: "" });
  const { data: savedVisibility } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", projectId, "visibility-settings"],
    queryFn: async () => { const response = await fetch(`/api/projects/${projectId}/visibility-settings`); if (!response.ok) throw new Error("Failed to load showcase settings"); return response.json(); },
    enabled: !!projectId,
  });
  const [inspectorOffset, setInspectorOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef({ startX: 0, startY: 0, originX: 0, originY: 0 });
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(".showcase-inspector")) return;
      const sectionElement = target.closest<HTMLElement>("[data-showcase-section]");
      const section = sectionElement?.dataset.showcaseSection as ShowcaseSection | undefined;
      if (section) {
        document.querySelectorAll("[data-showcase-section][data-showcase-selected]").forEach((node) => node.removeAttribute("data-showcase-selected"));
        sectionElement?.setAttribute("data-showcase-selected", "true");
        setSelectedSection(section);
      } else {
        document.querySelectorAll("[data-showcase-section][data-showcase-selected]").forEach((node) => node.removeAttribute("data-showcase-selected"));
        setSelectedSection(null);
      }
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, []);
  return <ShowcaseEditorProvider value={{ selectedSection, selectSection: setSelectedSection }}>
    <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true }}>
      <div className="showcase-editor-overlay">
        <LandingPage projectId={projectId} editorOverrides={{ heroTitle, heroDescription, ...sectionCopy, visibility: savedVisibility }} />
        <aside
          className="showcase-inspector"
          aria-label="Section properties"
          style={{ transform: `translate(${inspectorOffset.x}px, ${inspectorOffset.y}px)` }}
        >
          <div
            className="showcase-inspector-drag-handle"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              dragRef.current = { startX: event.clientX, startY: event.clientY, originX: inspectorOffset.x, originY: inspectorOffset.y };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const nextX = dragRef.current.originX + event.clientX - dragRef.current.startX;
              const nextY = dragRef.current.originY + event.clientY - dragRef.current.startY;
              const panel = event.currentTarget.parentElement?.getBoundingClientRect();
              const bounds = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
              const baseLeft = panel ? panel.left - inspectorOffset.x : 0;
              const baseTop = panel ? panel.top - inspectorOffset.y : 0;
              const minX = panel && bounds ? bounds.left + 4 - baseLeft : -window.innerWidth;
              const maxX = panel && bounds ? bounds.right - 4 - panel.width - baseLeft : window.innerWidth;
              const minY = panel && bounds ? bounds.top + 4 - baseTop : -window.innerHeight;
              const maxY = panel && bounds ? bounds.bottom - 4 - panel.height - baseTop : window.innerHeight;
              setInspectorOffset({ x: Math.min(maxX, Math.max(minX, nextX)), y: Math.min(maxY, Math.max(minY, nextY)) });
            }}
            onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
            onPointerCancel={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
            title="Drag properties panel"
          >
            <span className="showcase-inspector-drag-grip" aria-hidden="true">⋮⋮</span>
            <span>Properties</span>
          </div>
          <p className="eyebrow">SHOWCASE EDITOR</p>
          <h2>{selectedSection ? `${selectedSection[0].toUpperCase()}${selectedSection.slice(1)} properties` : "Select a section"}</h2>
          <p>{selectedSection ? "Edit the curated properties for this section here." : "Click a highlighted section in the preview to edit its properties."}</p>
          {selectedSection === "hero" && <div className="showcase-inspector-fields"><label>Title<Input value={heroTitle} onChange={(event) => setHeroTitle(event.target.value)} placeholder="Project title" /></label><label>Description<Textarea value={heroDescription} onChange={(event) => setHeroDescription(event.target.value)} placeholder="A short project description" /></label></div>}
          {selectedSection === "overview" && <div className="showcase-inspector-fields"><label>Heading<Input value={sectionCopy.overviewTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, overviewTitle: event.target.value }))} placeholder="Project Overview" /></label><label>Description<Textarea value={sectionCopy.overviewDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, overviewDescription: event.target.value }))} placeholder="Explore all aspects of this renovation" /></label></div>}
          {selectedSection === "timeline" && <div className="showcase-inspector-fields"><label>Heading<Input value={sectionCopy.timelineTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, timelineTitle: event.target.value }))} placeholder="Explore by Room" /></label><label>Description<Textarea value={sectionCopy.timelineDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, timelineDescription: event.target.value }))} placeholder="Click on rooms to filter ideas by location" /></label></div>}
          {selectedSection === "ideas" && <div className="showcase-inspector-fields"><label>Heading<Input value={sectionCopy.ideasTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, ideasTitle: event.target.value }))} placeholder="Renovation Ideas" /></label><label>Description<Textarea value={sectionCopy.ideasDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, ideasDescription: event.target.value }))} placeholder="Browse ideas by project status" /></label></div>}
        </aside>
      </div>
    </PreviewModeContext.Provider>
  </ShowcaseEditorProvider>;
}
