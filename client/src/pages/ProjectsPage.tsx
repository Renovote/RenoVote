import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { ProjectCard } from "@/components/ProjectCard";
import { ProjectPhasesEditor, ProjectPhasesOverflow } from "@/components/ProjectPhasesEditor";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Eye, EyeOff, Star, Archive, ArchiveRestore } from "lucide-react";
import type { Project } from "@contracts/models";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/contexts/ProjectContext";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";

function ProjectCounts({ projectId }: { projectId: string }) {
  const tasks = useQuery<unknown[]>({ queryKey: ["/api/projects", projectId, "tasks"] });
  const ideas = useQuery<unknown[]>({ queryKey: ["/api/projects", projectId, "ideas"] });
  return <dl className="public-address-highlights" aria-label="Project counts">
    {[{ label: "Tasks", query: tasks }, { label: "Ideas", query: ideas }].map(({ label, query }) => (
      <div key={label}><dt>{label}</dt><dd>{query.data?.length ?? "—"}</dd></div>
    ))}
  </dl>;
}

export default function ProjectsPage() {
  const { user } = useAuth();
  const { currentAddressId } = useAddress();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const { setDefaultProject, setCurrentProjectId } = useProject();
  const checklist = PAGE_CHECKLISTS.ProjectsPage;

  // Fetch projects for the selected address
  const projectsQueryKey = currentAddressId 
    ? [`/api/projects?addressId=${currentAddressId}`] 
    : ["/api/projects"];
  
  const { data: projects, isLoading } = useQuery<Project[]>({
    queryKey: projectsQueryKey,
    enabled: !!user,
  });

  const createMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; featuredImageUrl: string | null; startingImageUrl: string | null; isPublic: boolean; isDefault: boolean }) => {
      if (!currentAddressId) throw new Error("No address selected");
      const response = await apiRequest("POST", `/api/projects`, {
        addressId: currentAddressId,
        ownerId: user!.id,
        ...data,
      });
      return response.json() as Promise<Project>;
    },
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      setDialogOpen(false);
      if (project.isDefault) {
        await setDefaultProject(project.id);
      }
      toast({
        title: "Success",
        description: "Project created successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...changes }: { id: string; name?: string; description?: string; featuredImageUrl?: string | null; startingImageUrl?: string | null; isPublic?: boolean; isDefault?: boolean }) => {
      const response = await apiRequest("PATCH", `/api/projects/${id}`, changes);
      return response.json() as Promise<Project>;
    },
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      setDialogOpen(false);
      if (project.isDefault) {
        await setDefaultProject(project.id);
      }
      toast({
        title: "Success",
        description: "Project updated successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (projectId: string) => {
      return apiRequest("DELETE", `/api/projects/${projectId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      toast({
        title: "Success",
        description: "Project deleted successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const response = await apiRequest("POST", `/api/projects/${id}/${archived ? "archive" : "unarchive"}`);
      return response.json() as Promise<Project>;
    },
    onSuccess: (_project, { archived }) => {
      queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      toast({ title: archived ? "Project archived" : "Project restored" });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data = {
      name: formData.get("name") as string,
      description: formData.get("description") as string,
      featuredImageUrl: (formData.get("featuredImageUrl") as string)?.trim() || null,
      startingImageUrl: (formData.get("startingImageUrl") as string)?.trim() || null,
      isPublic: formData.get("isPublic") === "on",
      isDefault: formData.get("isDefault") === "on",
    };

    createMutation.mutate(data);
  };

  const handleDelete = (projectId: string) => {
    if (confirm("Are you sure you want to delete this project? This will also delete all associated phases, tasks, and ideas.")) {
      deleteMutation.mutate(projectId);
    }
  };

  const handleSetDefault = async (projectId: string) => {
    try {
      await setDefaultProject(projectId);
      queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      toast({ title: "Default project updated" });
    } catch (error) {
      toast({
        title: "Failed to set default project",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  };

  if (!currentAddressId) {
    return (
      <div className="bg-background px-3 py-4 sm:p-6">
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Address Selected</h2>
          <p>Please select an address to view and manage projects.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 bg-background px-3 py-4 sm:px-6 sm:py-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Projects</h1>
          <p className="text-muted-foreground">Manage your renovation projects</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={(open) => {
          setDialogOpen(open);
        }}>
          <DialogTrigger asChild>
            <Button data-testid="button-add-project">
              <Plus className="h-4 w-4 mr-2" />
              Add Project
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create New Project</DialogTitle>
              <DialogDescription>Add a new renovation project to this address.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Project Name</Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="e.g., Kitchen Remodel 2025"
                  defaultValue=""
                  required
                  data-testid="input-project-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  name="description"
                  placeholder="Describe this renovation project..."
                  defaultValue=""
                  rows={4}
                  data-testid="input-project-description"
                />
              </div>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="featuredImageUrl">Featured image URL</FieldLabel>
                  <Input
                    id="featuredImageUrl"
                    name="featuredImageUrl"
                    placeholder="https://example.com/project.jpg"
                    defaultValue=""
                  />
                  <FieldDescription>Shown on project cards. Publish the project to update its public image.</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="startingImageUrl">Starting photo URL</FieldLabel>
                  <Input id="startingImageUrl" name="startingImageUrl" placeholder="https://example.com/project-start.jpg" />
                  <FieldDescription>The original room before work began. Shown before task results in the published gallery.</FieldDescription>
                </Field>
              </FieldGroup>
              <div className="flex items-center space-x-2">
                <Switch
                  id="isPublic"
                  name="isPublic"
                  defaultChecked={false}
                  data-testid="switch-project-public"
                />
                <Label htmlFor="isPublic">Make this project publicly visible</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="isDefault"
                  name="isDefault"
                  defaultChecked={false}
                  data-testid="switch-project-default"
                />
                <Label htmlFor="isDefault">Set as default for this address</Label>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDialogOpen(false);
                  }}
                  data-testid="button-cancel-project"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  data-testid="button-submit-project"
                >
                  Create Project
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 w-full rounded-lg" />
          ))}
        </div>
      ) : projects && projects.length > 0 ? (
        <div className="project-card-grid" data-testid="project-card-grid">
          {projects.map(project => (
            <ProjectCard key={project.id}
              project={{ ...project, imageUrl: project.featuredImageUrl }}
              href="/public-preview"
              onExplore={() => setCurrentProjectId(project.id)}
              showAdminControls
              cornerActions={<>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={project.isArchived ? `Unarchive ${project.name}` : `Archive ${project.name}`}
                  disabled={archiveMutation.isPending}
                  onClick={() => archiveMutation.mutate({ id: project.id, archived: !project.isArchived })}
                  data-testid={`button-archive-project-${project.id}`}
                >
                  {project.isArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                </Button>
                <Button variant="outline" size="icon" aria-label={`Delete ${project.name}`} disabled={deleteMutation.isPending} onClick={() => handleDelete(project.id)} data-testid={`button-delete-project-${project.id}`}><Trash2 className="size-4" /></Button>
              </>}
              onUpdate={project.isArchived ? undefined : changes => updateMutation.mutateAsync({ id: project.id, ...changes })}
              adminControls={<>
                <div className="flex flex-wrap items-center gap-2">
                  {!!project.isArchived && <Badge variant="outline" data-testid={`badge-archived-${project.id}`}>Archived</Badge>}
                  {!!project.isDefault && <Badge variant="secondary">Default</Badge>}
                  <Button size="icon" variant="ghost" aria-label={`Set ${project.name} as default`} onClick={() => handleSetDefault(project.id)} disabled={project.isDefault || project.isArchived} data-testid={`button-set-default-${project.id}`}>
                    <Star className="size-4" fill={project.isDefault ? "currentColor" : "transparent"} />
                  </Button>
                  {project.isPublic ? <Eye className="size-4 text-muted-foreground" data-testid={`icon-public-${project.id}`} /> : <EyeOff className="size-4 text-muted-foreground" data-testid={`icon-private-${project.id}`} />}
                  <Label htmlFor={`project-public-${project.id}`}>{project.isPublic ? "Public" : "Private"}</Label>
                  <Switch id={`project-public-${project.id}`} checked={project.isPublic} disabled={updateMutation.isPending || project.isArchived} onCheckedChange={isPublic => updateMutation.mutate({ id: project.id, isPublic })} />
                </div>
              </>}
              fullWidthContent={<ProjectPhasesOverflow projectId={project.id} />}
            ><ProjectCounts projectId={project.id} /><ProjectPhasesEditor projectId={project.id} /></ProjectCard>
          ))}
        </div>
      ) : (
        null
      )}
    </div>
  );
}
