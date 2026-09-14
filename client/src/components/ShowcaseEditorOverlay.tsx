import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import LandingPage from "@/pages/LandingPage";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import { ShowcaseEditorProvider, type ShowcaseSection } from "@/contexts/ShowcaseEditorContext";

export function ShowcaseEditorOverlay({ projectId }: { projectId: string }) {
  const [selectedSection, setSelectedSection] = useState<ShowcaseSection | null>(null);
  const [heroTitle, setHeroTitle] = useState("");
  const [heroDescription, setHeroDescription] = useState("");
  const [inspectorOffset, setInspectorOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef({ startX: 0, startY: 0, originX: 0, originY: 0 });
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const section = (event.target as HTMLElement).closest<HTMLElement>("[data-showcase-section]")?.dataset.showcaseSection as ShowcaseSection | undefined;
      if (section) {
        document.querySelectorAll("[data-showcase-section][data-showcase-selected]").forEach((node) => node.removeAttribute("data-showcase-selected"));
        (event.target as HTMLElement).closest<HTMLElement>("[data-showcase-section]")?.setAttribute("data-showcase-selected", "true");
        setSelectedSection(section);
      }
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, []);
  return <ShowcaseEditorProvider value={{ selectedSection, selectSection: setSelectedSection }}>
    <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true }}>
      <div className="showcase-editor-overlay">
        <LandingPage projectId={projectId} editorOverrides={{ heroTitle, heroDescription }} />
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
              const minX = panel ? 16 - panel.left + inspectorOffset.x : -window.innerWidth;
              const maxX = panel ? window.innerWidth - 16 - panel.right + inspectorOffset.x : window.innerWidth;
              const minY = panel ? 16 - panel.top + inspectorOffset.y : -window.innerHeight;
              const maxY = panel ? window.innerHeight - 16 - panel.bottom + inspectorOffset.y : window.innerHeight;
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
        </aside>
      </div>
    </PreviewModeContext.Provider>
  </ShowcaseEditorProvider>;
}
