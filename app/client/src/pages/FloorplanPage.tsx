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

  return (
    <div className="p-6 bg-background space-y-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div>
        <h1 className="text-3xl font-bold">Interactive Floorplan</h1>
        <p className="text-muted-foreground">Click room markers to filter ideas by room</p>
      </div>
      {isLoading && !projects ? (
        <p className="text-sm text-muted-foreground">Loading projects…</p>
      ) : projects && projects.length > 0 ? null : (
        <p className="text-sm text-muted-foreground">
          Create a project to upload a floorplan for this address.
        </p>
      )}
      {!currentProject ? (
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p className="mb-4">Create a project to manage floorplans for this address.</p>
          <CreateProjectDialog
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
        </div>
      ) : (
        <FloorplanViewer projectId={currentProject?.id} onRoomClick={handleRoomClick} />
      )}
    </div>
  );
}
