import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Edit2, Trash2, Eye, EyeOff, Star } from "lucide-react";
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
import { resolveAssetUrl } from "@/lib/assetUrls";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";

export default function ProjectsPage() {
  const { user } = useAuth();
  const { currentAddressId } = useAddress();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const { setDefaultProject } = useProject();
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
    mutationFn: async (data: { id: string; name: string; description: string; featuredImageUrl: string | null; startingImageUrl: string | null; isPublic: boolean; isDefault: boolean }) => {
      const response = await apiRequest("PATCH", `/api/projects/${data.id}`, {
        name: data.name,
        description: data.description,
        featuredImageUrl: data.featuredImageUrl,
        startingImageUrl: data.startingImageUrl,
        isPublic: data.isPublic,
        isDefault: data.isDefault,
      });
      return response.json() as Promise<Project>;
    },
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      setDialogOpen(false);
      setEditingProject(null);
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

    if (editingProject) {
      updateMutation.mutate({ id: editingProject.id, ...data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleEdit = (project: Project) => {
    setEditingProject(project);
    setDialogOpen(true);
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
          if (!open) setEditingProject(null);
        }}>
          <DialogTrigger asChild>
            <Button data-testid="button-add-project">
              <Plus className="h-4 w-4 mr-2" />
              Add Project
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingProject ? "Edit Project" : "Create New Project"}</DialogTitle>
              <DialogDescription>
                {editingProject ? "Update project details below." : "Add a new renovation project to this address."}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Project Name</Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="e.g., Kitchen Remodel 2025"
                  defaultValue={editingProject?.name}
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
                  defaultValue={editingProject?.description || ""}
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
                    defaultValue={editingProject?.featuredImageUrl ?? ""}
                  />
                  <FieldDescription>Shown on project cards. Publish the project to update its public image.</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="startingImageUrl">Starting photo URL</FieldLabel>
                  <Input id="startingImageUrl" name="startingImageUrl" defaultValue={editingProject?.startingImageUrl ?? ""} placeholder="https://example.com/project-start.jpg" />
                  <FieldDescription>The original room before work began. Shown before task results in the published gallery.</FieldDescription>
                </Field>
              </FieldGroup>
              <div className="flex items-center space-x-2">
                <Switch
                  id="isPublic"
                  name="isPublic"
                  defaultChecked={editingProject?.isPublic ?? false}
                  data-testid="switch-project-public"
                />
                <Label htmlFor="isPublic">Make this project publicly visible</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="isDefault"
                  name="isDefault"
                  defaultChecked={editingProject?.isDefault ?? false}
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
                    setEditingProject(null);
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
                  {editingProject ? "Update Project" : "Create Project"}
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
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Card key={project.id} className="overflow-hidden" data-testid={`card-project-${project.id}`}>
              {project.featuredImageUrl && (
                <img
                  src={resolveAssetUrl(project.featuredImageUrl)}
                  alt={project.name}
                  className="aspect-video w-full object-cover"
                  loading="lazy"
                />
              )}
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <CardTitle className="text-xl">{project.name}</CardTitle>
                    {project.isDefault && <Badge variant="secondary">Default</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleSetDefault(project.id)}
                      disabled={project.isDefault}
                      data-testid={`button-set-default-${project.id}`}
                    >
                      <Star
                        className="h-4 w-4"
                        fill={project.isDefault ? "currentColor" : "transparent"}
                      />
                    </Button>
                    {project.isPublic ? (
                      <Eye className="h-4 w-4 text-muted-foreground" data-testid={`icon-public-${project.id}`} />
                    ) : (
                      <EyeOff className="h-4 w-4 text-muted-foreground" data-testid={`icon-private-${project.id}`} />
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground mb-4">
                  {project.description || "No description"}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleEdit(project)}
                    data-testid={`button-edit-project-${project.id}`}
                  >
                    <Edit2 className="h-3 w-3 mr-1" />
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDelete(project.id)}
                    data-testid={`button-delete-project-${project.id}`}
                  >
                    <Trash2 className="h-3 w-3 mr-1" />
                    Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Projects Yet</h2>
          <p className="mb-4">Create your first renovation project to get started!</p>
          <Button onClick={() => setDialogOpen(true)} data-testid="button-create-first-project">
            <Plus className="h-4 w-4 mr-2" />
            Create Your First Project
          </Button>
        </div>
      )}
    </div>
  );
}
