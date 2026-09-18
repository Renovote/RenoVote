import { useState } from "react";
import { ProjectCard } from "./ProjectCard";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Project } from "@contracts/models";
import { Loader2, Star } from "lucide-react";
import { useProject } from "@/contexts/ProjectContext";

interface ProjectsManagementPanelProps {
  addressId: string;
}

export function ProjectsManagementPanel({ addressId }: ProjectsManagementPanelProps) {
  const { toast } = useToast();
  const { setDefaultProject, setCurrentProjectId } = useProject();
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);

  const { data: projects, isLoading } = useQuery<Project[]>({
    queryKey: [`/api/projects?addressId=${addressId}`],
  });

  const handleTogglePublic = async (projectId: string, isCurrentlyPublic: boolean) => {
    try {
      await apiRequest("PATCH", `/api/projects/${projectId}`, {
        isPublic: !isCurrentlyPublic,
      });

      await queryClient.invalidateQueries({ queryKey: [`/api/projects`] });
      await queryClient.invalidateQueries({ queryKey: [`/api/projects?addressId=${addressId}`] });

      toast({
        title: isCurrentlyPublic ? "Project made private" : "Project made public",
        description: isCurrentlyPublic
          ? "This project is no longer visible in the public showcase"
          : "This project is now visible in the public showcase",
      });
    } catch (error) {
      toast({
        title: "Failed to update project",
        variant: "destructive",
      });
    }
  };

  const handleSetDefault = async (projectId: string) => {
    try {
      setSettingDefaultId(projectId);
      await setDefaultProject(projectId);
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: [`/api/projects?addressId=${addressId}`] });
      toast({ title: "Default project updated" });
    } catch (error) {
      toast({
        title: "Failed to set default project",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setSettingDefaultId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!projects || projects.length === 0) {
    return (
      <div className="p-6 text-center">
        <p className="text-muted-foreground">No projects found for this address.</p>
        <p className="text-sm text-muted-foreground mt-2">Create a project to get started.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="font-medium">Public Visibility</h3>
        <p className="text-sm text-muted-foreground">
          Control which projects are visible in your public showcase
        </p>
      </div>

      <div className="project-card-grid">
        {projects.map(project => (
          <ProjectCard key={project.id} project={{ ...project, imageUrl: project.featuredImageUrl }}
            href="/public-preview" onExplore={() => setCurrentProjectId(project.id)}
            testId={`project-item-${project.id}`} showAdminControls
            adminControls={<div className="flex flex-wrap items-center gap-2">
              {project.isDefault && <Badge variant="secondary">Default</Badge>}
              <Button size="icon" variant="ghost" aria-label={`Set ${project.name} as default`} onClick={() => handleSetDefault(project.id)} disabled={project.isDefault || settingDefaultId === project.id} data-testid={`button-set-default-project-${project.id}`}>
                <Star className="size-4" fill={project.isDefault ? "currentColor" : "transparent"} />
              </Button>
              <Label htmlFor={`public-toggle-${project.id}`}>{project.isPublic ? "Public" : "Private"}</Label>
              <Switch id={`public-toggle-${project.id}`} checked={project.isPublic} onCheckedChange={() => handleTogglePublic(project.id, project.isPublic)} data-testid={`toggle-public-${project.id}`} />
            </div>}
          />
        ))}
      </div>
    </div>
  );
}
