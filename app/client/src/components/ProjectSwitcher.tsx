import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useProject } from "@/contexts/ProjectContext";
import { Star } from "lucide-react";
import { useState } from "react";

export function ProjectSwitcher() {
  const { projects, currentProject, setCurrentProjectId, setDefaultProject, isLoading } = useProject();
  const { toast } = useToast();
  const [isUpdatingDefault, setIsUpdatingDefault] = useState(false);

  if (isLoading) {
    return <Skeleton className="h-9 w-[240px]" />;
  }

  if (!projects || projects.length === 0) {
    return null;
  }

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

  return (
    <div className="flex items-center gap-2">
      <Select
        value={currentProject?.id ?? ""}
        onValueChange={(value) => setCurrentProjectId(value || null)}
      >
        <SelectTrigger className="w-[240px]" data-testid="select-project">
          <SelectValue placeholder="Select a project" />
        </SelectTrigger>
        <SelectContent>
          {projects.map((project) => (
            <SelectItem key={project.id} value={project.id}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">{project.name}</span>
                {project.isDefault && <Badge variant="secondary">Default</Badge>}
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
    </div>
  );
}
