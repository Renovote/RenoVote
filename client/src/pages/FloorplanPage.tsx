import { FloorplanViewer } from "@/components/FloorplanViewer";
import { useProject } from "@/contexts/ProjectContext";
import { useLocation } from "wouter";
import { ProjectRequiredState } from "@/components/ProjectRequiredState";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function FloorplanPage() {
  const { currentProject, isLoading } = useProject();
  const [, navigate] = useLocation();
  const checklist = PAGE_CHECKLISTS.FloorplanPage;

  const handleRoomClick = (room: string) => {
    navigate(`/ideas?room=${encodeURIComponent(room)}`);
  };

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
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-4 pt-3 sm:px-6 sm:pb-6 sm:pt-4">
        <div className="mx-auto flex h-full w-full max-w-7xl flex-1 flex-col">
          {!currentProject ? (
            <ProjectRequiredState isLoading={isLoading} />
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
