import { useEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useProject } from "@/contexts/ProjectContext";
import { ShowcaseEditorOverlay } from "@/components/ShowcaseEditorOverlay";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import LandingPage from "@/pages/LandingPage";

export default function PublicPreviewPage() {
  const { currentProject, isLoading } = useProject();
  const previewRef = useRef<HTMLDivElement>(null);
  const [, setLocation] = useLocation();
  const search = useSearch();
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  useEffect(() => {
    if (new URLSearchParams(search).get("edit") === "1" && currentProject) {
      setEditingProjectId(currentProject.id);
    }
  }, [search, currentProject]);
  useEffect(() => {
    const header = document.querySelector(".workspace-header");
    if (!header || !previewRef.current) return;
    const measure = () => previewRef.current?.style.setProperty("--showcase-workspace-header-height", `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [currentProject?.id]);
  if (isLoading || !currentProject) return null;
  const editing = editingProjectId === currentProject.id;
  return <div ref={previewRef} className="showcase-admin-preview relative isolate z-0 flex min-w-0 flex-col gap-4 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{currentProject.isPublic ? "Showcase draft" : "Private showcase"} · Explore your project before publishing.</p>
    </div>
    {editing ? <ShowcaseEditorOverlay key={currentProject.id} projectId={currentProject.id} onDone={() => { setEditingProjectId(null); setLocation("/public-preview"); }} /> :
      <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true, showPrivateContent: true }}><LandingPage key={currentProject.id} projectId={currentProject.id} /></PreviewModeContext.Provider>}
  </div>;
}
