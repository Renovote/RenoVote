import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { useToast } from "@/hooks/use-toast";
import { useProject } from "@/contexts/ProjectContext";
import { useAddress } from "@/contexts/AddressContext";
import { Star, Plus } from "lucide-react";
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
  const { projects, currentProject, setCurrentProjectId, setDefaultProject, isLoading } = useProject();
  const { currentAddressId } = useAddress();
  const { toast } = useToast();
  const [isUpdatingDefault, setIsUpdatingDefault] = useState(false);

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const ADD_PROJECT_VALUE = "__add_project__";

  const handleSetDefault = async () => {
    if (!currentProject) return;
    try {
      setIsUpdatingDefault(true);
      await setDefaultProject(currentProject.id);
      toast({ title: "Default project updated" });
    } catch (error) {
      toast({
        title: "Failed to update default project",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setIsUpdatingDefault(false);
    }
  };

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
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-[240px]" />
          <Button variant="ghost" size="icon" disabled>
            <Star className="h-4 w-4" />
          </Button>
        </div>
        <CreateProjectDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      </>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <Select
          value={currentProject?.id ?? ""}
          onValueChange={handleProjectChange}
        >
          <SelectTrigger className="w-[240px]" data-testid="select-project">
            <SelectValue placeholder="Select a project" />
          </SelectTrigger>
          <SelectContent>
            {projects?.map((project) => (
              <SelectItem key={project.id} value={project.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{project.name}</span>
                  {project.isDefault && <Badge variant="secondary">Default</Badge>}
                </div>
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
        {projects && projects.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            onClick={handleSetDefault}
            disabled={!currentProject || currentProject.isDefault || isUpdatingDefault}
            data-testid="button-set-default-project"
          >
            <Star
              className="h-4 w-4"
              fill={currentProject?.isDefault ? "currentColor" : "transparent"}
            />
          </Button>
        )}
      </div>
      <CreateProjectDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
    </>
  );
}
