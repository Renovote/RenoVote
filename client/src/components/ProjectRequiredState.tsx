import { FolderPlus, Plus } from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

interface ProjectRequiredStateProps {
  isLoading?: boolean;
  /** Reuse an existing creation dialog when the surrounding page owns one. */
  onCreate?: () => void;
}

export function ProjectRequiredState({ isLoading = false, onCreate }: ProjectRequiredStateProps) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading projects" className="flex flex-col items-center gap-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-full max-w-sm" />
        <span className="sr-only">Loading projects…</span>
      </div>
    );
  }

  const trigger = (
    <Button onClick={onCreate} data-testid="button-create-first-project">
      <Plus data-icon="inline-start" />
      Create Your First Project
    </Button>
  );

  return (
    <Empty data-testid="project-required-state">
      <EmptyHeader>
        <EmptyMedia variant="icon"><FolderPlus /></EmptyMedia>
        <EmptyTitle>Create a project to get started</EmptyTitle>
        <EmptyDescription data-testid="text-no-project">
          Your project brings together your ideas, tasks, budget, and renovation team.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {onCreate ? trigger : <CreateProjectDialog trigger={trigger} />}
      </EmptyContent>
    </Empty>
  );
}
