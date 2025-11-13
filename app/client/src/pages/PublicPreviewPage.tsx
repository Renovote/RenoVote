import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import type { Project, Phase, Idea } from "@shared/drizzle-schema";
import { PublishPreviewOverlay } from "@/components/PublishPreviewOverlay";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Plus, Eye, EyeOff } from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ProjectsManagementPanel } from "@/components/ProjectsManagementPanel";
import { ensureArray } from "@/lib/utils";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function PublicPreviewPage() {
  const { user } = useAuth();
  const { currentAddressId } = useAddress();
  const [projectsManagementOpen, setProjectsManagementOpen] = useState(false);
  const checklist = PAGE_CHECKLISTS.PublicPreviewPage;

  const projectsQueryKey = currentAddressId 
    ? [`/api/projects?addressId=${currentAddressId}`] 
    : ["/api/projects"];
  
  const { data: projects, isLoading: loadingProjects } = useQuery<Project[]>({
    queryKey: projectsQueryKey,
    enabled: !!user,
  });

  const projectList = ensureArray(projects);
  const publicProjects = projectList.filter((project) => project?.isPublic);
  const hasPublicProjects = publicProjects.length > 0;
  const currentProject = publicProjects[0];

  const { data: phases, isLoading: loadingPhases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  if (loadingProjects || !user) {
    return (
      <div className="p-6 space-y-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <div className="flex h-full w-full items-center justify-center">
          <Skeleton className="h-32 w-32 rounded-lg" />
        </div>
      </div>
    );
  }

  if (!currentAddressId) {
    return (
      <div className="p-6 bg-background">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Address Selected</h2>
          <p>Please select an address to preview the public showcase.</p>
        </div>
      </div>
    );
  }

  if (projectList.length === 0) {
    return (
      <div className="p-6 bg-background">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p className="mb-4">Create your first renovation project to get started!</p>
          <CreateProjectDialog 
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (!hasPublicProjects) {
    return (
      <div className="relative h-full w-full">
        <div className="absolute left-1/2 top-4 z-50 w-full max-w-3xl -translate-x-1/2">
          <PageChecklist
            intent={checklist.intent}
            items={checklist.todos}
            todoTitle={checklist.title}
            className={checklist.className}
          />
        </div>
        {/* Grayed out preview in background */}
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <PublishPreviewOverlay projectId={projectList[0].id} phases={ensureArray(phases)} ideas={ensureArray(ideas)} />
        </div>

        {/* Overlay message */}
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="max-w-md p-8 text-center space-y-4">
            <div className="flex justify-center">
              <div className="rounded-full bg-muted p-4">
                <EyeOff className="h-8 w-8 text-muted-foreground" />
              </div>
            </div>
            
            <h2 className="text-2xl font-semibold" data-testid="text-no-public-projects">
              No Public Projects
            </h2>
            
            <p className="text-muted-foreground">
              You have {projects.length} {projects.length === 1 ? 'project' : 'projects'} in this address, 
              but none are set to public. Make a project public to see it in the preview showcase.
            </p>

            <Sheet open={projectsManagementOpen} onOpenChange={setProjectsManagementOpen}>
              <SheetTrigger asChild>
                <Button variant="default" data-testid="button-make-public">
                  <Eye className="h-4 w-4 mr-2" />
                  Make a Project Public
                </Button>
              </SheetTrigger>
              <SheetContent className="w-96 overflow-auto">
                <SheetHeader>
                  <SheetTitle>Manage Projects</SheetTitle>
                </SheetHeader>
                <div className="mt-6">
                  {currentAddressId && <ProjectsManagementPanel addressId={currentAddressId} />}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full space-y-6 p-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <PublishPreviewOverlay projectId={currentProject.id} phases={ensureArray(phases)} ideas={ensureArray(ideas)} />
    </div>
  );
}
