import { useState } from "react";
import { useProject } from "@/contexts/ProjectContext";
import { ShowcaseEditorOverlay } from "@/components/ShowcaseEditorOverlay";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import LandingPage from "@/pages/LandingPage";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Pencil } from "lucide-react";

export default function PublicPreviewPage() {
  const { currentProject, isLoading } = useProject();
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!currentProject) return <div className="flex flex-col items-center gap-4 p-8"><p>Create a project to explore your showcase.</p><CreateProjectDialog /></div>;
  const editing = editingProjectId === currentProject.id;
  return <div className="flex min-w-0 flex-col gap-4 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{currentProject.isPublic ? "Showcase draft" : "Private showcase"} · Explore your project before publishing.</p>
      {!editing && <Button onClick={() => setEditingProjectId(currentProject.id)}><Pencil data-icon="inline-start" />Edit showcase</Button>}
    </div>
    {editing ? <ShowcaseEditorOverlay key={currentProject.id} projectId={currentProject.id} onDone={() => setEditingProjectId(null)} /> :
      <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true, showPrivateContent: true }}><LandingPage key={currentProject.id} projectId={currentProject.id} /></PreviewModeContext.Provider>}
  </div>;
}
