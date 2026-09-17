import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import LandingPage from "@/pages/LandingPage";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import { ShowcaseEditorProvider, type ShowcaseSection } from "@/contexts/ShowcaseEditorContext";
import type { Project, ProjectVisibilitySettings } from "@contracts/models";

function readDisplayedProperty(sectionName: string, label: string) {
  const section = document.querySelector<HTMLElement>(`[data-showcase-section="${sectionName}"]`);
  if (!section) return "";
  if (label.toLowerCase().includes("title") || label.toLowerCase().includes("heading")) {
    return section.querySelector("h1, h2, h3")?.textContent?.trim() ?? "";
  }
  return section.querySelector("h1 + p, h2 + p, h3 + p, p")?.textContent?.trim() ?? "";
}

export function ShowcaseEditorOverlay({ projectId }: { projectId: string }) {
  const [selectedSection, setSelectedSection] = useState<ShowcaseSection | null>(null);
  const [heroTitle, setHeroTitle] = useState("");
  const [heroDescription, setHeroDescription] = useState("");
  const [sectionCopy, setSectionCopy] = useState({ overviewTitle: "", overviewDescription: "", timelineTitle: "", timelineDescription: "", currentProgressTitle: "", currentProgressDescription: "", ideasTitle: "", ideasDescription: "" });
  const { data: savedVisibility } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", projectId, "visibility-settings"],
    queryFn: async () => { const response = await fetch(`/api/projects/${projectId}/visibility-settings`); if (!response.ok) throw new Error("Failed to load showcase settings"); return response.json(); },
    enabled: !!projectId,
  });
  const { data: project } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    queryFn: async () => { const response = await fetch(`/api/projects/${projectId}`); if (!response.ok) throw new Error("Failed to load project"); return response.json(); },
    enabled: !!projectId,
  });
  const [inspectorOffset, setInspectorOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef({ startX: 0, startY: 0, originX: 0, originY: 0 });
  const propertyChangesRef = useRef(new Map<string, { label: string; from: string; to: string }>());
  const projectInitializedRef = useRef(false);
  useEffect(() => {
    if (!project || projectInitializedRef.current) return;
    setHeroTitle(project.name ?? "");
    setHeroDescription(project.description ?? "");
    propertyChangesRef.current.set("heroTitle", { label: "Title", from: project.name ?? "", to: project.name ?? "" });
    propertyChangesRef.current.set("heroDescription", { label: "Description", from: project.description ?? "", to: project.description ?? "" });
    projectInitializedRef.current = true;
  }, [project]);
  useEffect(() => {
    const readSection = (name: string) => {
      return {
        title: readDisplayedProperty(name, "Heading"),
        description: readDisplayedProperty(name, "Description"),
      };
    };
    const overview = readSection("vendors");
    const timeline = readSection("timeline");
    const ideas = readSection("ideas");
    if (!overview.title && !timeline.title && !ideas.title) return;
    setSectionCopy((current) => ({ ...current, overviewTitle: overview.title, overviewDescription: overview.description, timelineTitle: timeline.title, timelineDescription: timeline.description, ideasTitle: ideas.title, ideasDescription: ideas.description }));
    for (const [key, label, value] of [["overviewTitle", "Heading", overview.title], ["overviewDescription", "Description", overview.description], ["timelineTitle", "Heading", timeline.title], ["timelineDescription", "Description", timeline.description], ["ideasTitle", "Heading", ideas.title], ["ideasDescription", "Description", ideas.description]] as const) {
      propertyChangesRef.current.set(key, { label, from: value, to: value });
    }
  }, []);
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(".showcase-inspector")) return;
      const sectionElement = target.closest<HTMLElement>("[data-showcase-section]");
      const section = sectionElement?.dataset.showcaseSection as ShowcaseSection | undefined;
      if (section) {
        if (section === "vendors") {
          const title = readDisplayedProperty(section, "Heading");
          const description = readDisplayedProperty(section, "Description");
          setSectionCopy((current) => ({ ...current, overviewTitle: title, overviewDescription: description }));
          if (!propertyChangesRef.current.has("overviewTitle")) propertyChangesRef.current.set("overviewTitle", { label: "Vendor heading", from: title, to: title });
          if (!propertyChangesRef.current.has("overviewDescription")) propertyChangesRef.current.set("overviewDescription", { label: "Vendor description", from: description, to: description });
        }
        if (section === "current-progress" && !propertyChangesRef.current.has("currentProgressTitle")) {
          const title = readDisplayedProperty(section, "Heading");
          const description = readDisplayedProperty(section, "Description");
          setSectionCopy((current) => ({ ...current, currentProgressTitle: title, currentProgressDescription: description }));
          propertyChangesRef.current.set("currentProgressTitle", { label: "Timeline heading", from: title, to: title });
          propertyChangesRef.current.set("currentProgressDescription", { label: "Timeline description", from: description, to: description });
        }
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
  useEffect(() => {
    const markDirty = (event: Event) => {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement;
      if (!target?.matches("input, textarea")) return;
      const label = target.closest("label")?.firstChild?.textContent?.trim() || "Showcase property";
      const key = target.id || label;
      const existing = propertyChangesRef.current.get(key);
      let initialValue = existing?.from ?? "";
      if (!existing && selectedSection) {
        initialValue = readDisplayedProperty(selectedSection, label);
      }
      propertyChangesRef.current.set(key, { label, from: initialValue, to: target.value.trim() });
      const changes = [...propertyChangesRef.current.values()].filter((change) => change.from !== change.to && change.to !== "");
      window.dispatchEvent(new CustomEvent("renovote:showcase-dirty", { detail: { dirty: changes.length > 0, changes } }));
    };
    const root = document.querySelector(".showcase-editor-overlay");
    root?.addEventListener("input", markDirty);
    return () => root?.removeEventListener("input", markDirty);
  }, [selectedSection]);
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
          <h2>{selectedSection === "current-progress" ? "Current Progress properties" : selectedSection ? `${selectedSection[0].toUpperCase()}${selectedSection.slice(1)} properties` : "Select a section"}</h2>
          <p>{selectedSection ? "Edit the curated properties for this section here." : "Click a highlighted section in the preview to edit its properties."}</p>
          {selectedSection === "hero" && <div className="showcase-inspector-fields"><label>Title<Input value={heroTitle} onChange={(event) => setHeroTitle(event.target.value)} placeholder="Project title" /></label><label>Description<Textarea value={heroDescription} onChange={(event) => setHeroDescription(event.target.value)} placeholder="A short project description" /></label></div>}
          {selectedSection === "vendors" && <div className="showcase-inspector-fields"><label>Heading<Input id="overviewTitle" value={sectionCopy.overviewTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, overviewTitle: event.target.value }))} placeholder="Vendors" /></label><label>Description<Textarea id="overviewDescription" value={sectionCopy.overviewDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, overviewDescription: event.target.value }))} placeholder="The people behind this renovation" /></label></div>}
          {selectedSection === "costs" && <p>Costs come from the project’s phases, tasks, and items. Configure public price and item visibility in Showcase settings.</p>}
          {selectedSection === "timeline" && <div className="showcase-inspector-fields"><label>Heading<Input value={sectionCopy.timelineTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, timelineTitle: event.target.value }))} placeholder="Explore by Room" /></label><label>Description<Textarea value={sectionCopy.timelineDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, timelineDescription: event.target.value }))} placeholder="Click on rooms to filter ideas by location" /></label></div>}
          {selectedSection === "ideas" && <div className="showcase-inspector-fields"><label>Heading<Input value={sectionCopy.ideasTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, ideasTitle: event.target.value }))} placeholder="Renovation Ideas" /></label><label>Description<Textarea value={sectionCopy.ideasDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, ideasDescription: event.target.value }))} placeholder="Browse ideas by project status" /></label></div>}
          {selectedSection === "current-progress" && <div className="showcase-inspector-fields"><label>Heading<Input id="currentProgressTitle" value={sectionCopy.currentProgressTitle} onChange={(event) => setSectionCopy((current) => ({ ...current, currentProgressTitle: event.target.value }))} /></label><label>Description<Textarea id="currentProgressDescription" value={sectionCopy.currentProgressDescription} onChange={(event) => setSectionCopy((current) => ({ ...current, currentProgressDescription: event.target.value }))} /></label></div>}
        </aside>
      </div>
    </PreviewModeContext.Provider>
  </ShowcaseEditorProvider>;
}
