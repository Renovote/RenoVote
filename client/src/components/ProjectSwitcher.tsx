import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { useToast } from "@/hooks/use-toast";
import { useProject } from "@/contexts/ProjectContext";
import { useAddress } from "@/contexts/AddressContext";
import { Plus } from "lucide-react";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectSeparator,
} from "@/components/ui/select";

export function ProjectSwitcher() {
  const { projects, currentProject, setCurrentProjectId, isLoading } = useProject();
  const { currentAddressId } = useAddress();
  const { toast } = useToast();

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const ADD_PROJECT_VALUE = "__add_project__";

  const handleProjectChange = (value: string) => {
    if (value === ADD_PROJECT_VALUE) {
      if (!currentAddressId) {
        toast({
          title: "Select an address first",
          description: "Choose an address before creating a project.",
        });
        return;
      }
      setCreateDialogOpen(true);
      return;
    }
    setCurrentProjectId(value || null);
  };

  if (isLoading) {
    return (
      <>
        <Skeleton className="h-9 w-[min(42vw,240px)]" />
        <CreateProjectDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      </>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2 shrink-0 max-w-full">
        <Select
          value={currentProject?.id ?? ""}
          onValueChange={handleProjectChange}
        >
          <SelectTrigger className="w-[min(42vw,240px)] min-w-0 max-w-sm" aria-label="Project" data-testid="select-project">
            <SelectValue placeholder="Select a project" />
          </SelectTrigger>
          <SelectContent>
            {projects?.map((project) => (
              <SelectItem key={project.id} value={project.id}>
                <span className="truncate">{project.name}</span>
              </SelectItem>
            ))}
            {projects && projects.length > 0 && <SelectSeparator />}
            <SelectItem
              value={ADD_PROJECT_VALUE}
              disabled={!currentAddressId}
              data-testid="option-project-add-new"
            >
              <div className="flex items-center gap-2 text-primary">
                <Plus className="h-3 w-3" />
                <span>{currentAddressId ? "Add Project" : "Select address first"}</span>
              </div>
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <CreateProjectDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
    </>
  );
}
