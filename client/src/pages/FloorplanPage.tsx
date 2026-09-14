import { FloorplanViewer } from "@/components/FloorplanViewer";
import { useProject } from "@/contexts/ProjectContext";
import { useLocation } from "wouter";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function FloorplanPage() {
  const { projects, currentProject, isLoading } = useProject();
  const [, navigate] = useLocation();
  const checklist = PAGE_CHECKLISTS.FloorplanPage;

  const handleRoomClick = (room: string) => {
    navigate(`/ideas?room=${encodeURIComponent(room)}`);
  };

  const showProjectHint =
    (isLoading && !projects) || (projects && projects.length > 0)
      ? null
      : "Create a project to upload a floorplan for this address.";

  return (
    <div className="flex h-full flex-1 flex-col bg-background">
      <div className="border-b bg-background/80 px-4 pb-6 pt-6 sm:px-6">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
          <PageChecklist
            intent={checklist.intent}
            items={checklist.todos}
            todoTitle={checklist.title}
            className={checklist.className}
          />
          <div className="space-y-2">
            <h1 className="text-3xl font-bold">Interactive Floorplan</h1>
            <p className="text-muted-foreground">Click room markers to filter ideas by room.</p>
            {isLoading && !projects ? (
              <p className="text-sm text-muted-foreground">Loading projects…</p>
            ) : showProjectHint ? (
              <p className="text-sm text-muted-foreground">{showProjectHint}</p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-4 pt-3 sm:px-6 sm:pb-6 sm:pt-4">
        <div className="mx-auto flex h-full w-full max-w-7xl flex-1 flex-col">
          {!currentProject ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed bg-card/40 p-6 text-center text-muted-foreground sm:p-12">
              <h2 className="mb-2 text-xl font-semibold">No Project Found</h2>
              <p className="mb-6 max-w-md text-sm">
                Create a project to manage floorplans, upload images or PDFs, and start mapping the rooms in your space.
              </p>
              <CreateProjectDialog
                trigger={
                  <Button data-testid="button-create-first-project">
                    <Plus className="mr-2 h-4 w-4" />
                    Create Your First Project
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="flex h-full flex-1 flex-col overflow-hidden">
              <FloorplanViewer projectId={currentProject?.id} onRoomClick={handleRoomClick} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
