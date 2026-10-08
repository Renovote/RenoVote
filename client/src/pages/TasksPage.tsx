import { prepareImageForUpload } from "@/lib/imageCompression";
import { ShowcaseStory } from "@/components/ShowcaseStory";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useProject } from "@/contexts/ProjectContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Upload, Image as ImageIcon, Store, X, Edit, Trash2, Archive, ArchiveRestore } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BudgetEntryEditor } from "@/components/BudgetEntryEditor";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { IdeaCardCollection } from "@/components/IdeaCardCollection";
import { IdeaCard } from "@/components/IdeaCard";
import type { Status } from "@/components/StatusBadge";
import { safeVotes, toNumberOrZero } from "@/lib/utils";
import { formatCurrency } from "@/lib/currency";
import { ProductPriceEditor } from "@/components/ProductPriceEditor";
import type { FeaturedItem } from "@contracts/models";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import type { Phase, Task, TaskCost, Idea, TaskPhoto, TaskVisibilityOverride, Vendor } from "@contracts/models";
import { ItemVisibilitySettings } from "@/components/ItemVisibilitySettings";
import { AddTaskCostDialog } from "@/components/AddTaskCostDialog";
import type { FloorplanSummary } from "@/types/floorplan";
import { InlineProjectField } from "@/components/InlineProjectField";
import { Switch } from "@/components/ui/switch";
import { InlineStatus } from "@/components/InlineStatus";
import { TaskMedia } from "@/components/TaskMedia";
import { MediaDisplay } from "@/components/MediaDisplay";
import { MediaLinkControl } from "@/components/MediaLinkControl";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import { Checkbox } from "@/components/ui/checkbox";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function TasksPage() {
  const [addTaskDialogOpen, setAddTaskDialogOpen] = useState(false);
  const [taskIdeasDialogOpen, setTaskIdeasDialogOpen] = useState(false);
  const [taskPhotosDialogOpen, setTaskPhotosDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskName, setTaskName] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskPhaseId, setTaskPhaseId] = useState("");
  const [taskStatus, setTaskStatus] = useState("pending");
  const [isDiy, setIsDiy] = useState(false);
  const [diySavings, setDiySavings] = useState("0");
  const [taskStartDate, setTaskStartDate] = useState("");
  const [taskEndDate, setTaskEndDate] = useState("");
  const [selectedIdeaIds, setSelectedIdeaIds] = useState<string[]>([]);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const [vendorId, setVendorId] = useState("");
  const { user } = useAuth();
  const { currentProject, isLoading: loadingProjects } = useProject();
  const { toast } = useToast();

  const resetTaskForm = () => {
    setEditingTask(null);
    setTaskName("");
    setTaskDescription("");
    setTaskPhaseId("");
    setTaskStatus("pending");
    setIsDiy(false);
    setDiySavings("0");
    setTaskStartDate("");
    setTaskEndDate("");
    setSelectedIdeaIds([]);
    setSelectedRoomIds([]);
    setVendorId("");
  };
  const { data: featuredProducts = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["/api/projects", currentProject?.id, "featured-items"],
    enabled: !!currentProject,
  });

  const { data: phases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: tasks, isLoading: loadingTasks } = useQuery<Task[]>({
    queryKey: ["/api/projects", currentProject?.id, "tasks"],
    enabled: !!currentProject,
  });

  const { data: projectIdeas } = useQuery<Idea[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  const { data: vendors } = useQuery<any[]>({
    queryKey: ["/api/projects", currentProject?.id, "vendors"],
    enabled: !!currentProject,
  });

  const { data: floorplanRoomSummary } = useQuery<FloorplanSummary>({
    queryKey: ["/api/projects", currentProject?.id, "floorplan-rooms"],
    enabled: !!currentProject && addTaskDialogOpen,
  });
  const rooms = floorplanRoomSummary?.rooms ?? [];
  const taskList = tasks ?? [];
  const hasTasks = taskList.length > 0;
  const checklist = PAGE_CHECKLISTS.TasksPage;

  const createTaskMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; phaseId: string; projectId: string; status: string; startDate?: string; endDate?: string; ideaIds: string[] }) => {
      const response = await apiRequest("POST", "/api/tasks", data);
      const task = await response.json();
      
      if (data.ideaIds && data.ideaIds.length > 0) {
        await Promise.all(
          data.ideaIds.map(ideaId =>
            apiRequest("PATCH", `/api/ideas/${ideaId}`, { taskId: task.id })
          )
        );
      }
      
      return task;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "ideas"] });
      setAddTaskDialogOpen(false);
      resetTaskForm();
      toast({ title: "Task created successfully" });
    },
    onError: () => {
      toast({ title: "Failed to create task", variant: "destructive" });
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: async (data: { id: string; name: string; description: string; phaseId: string; status: string; startDate?: string; endDate?: string }) => {
      const response = await apiRequest("PATCH", `/api/tasks/${data.id}`, data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "tasks"] });
      setAddTaskDialogOpen(false);
      resetTaskForm();
      toast({ title: "Task updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update task", variant: "destructive" });
    },
  });


  const handleEditTask = async (task: Task) => {
    setEditingTask(task);
    setTaskName(task.name);
    setTaskDescription(task.description || "");
    setTaskPhaseId(task.phaseId);
    setTaskStatus(task.status);
    setIsDiy(task.isDiy ?? false);
    setDiySavings(String(task.diySavings ?? "0"));
    setTaskStartDate(task.startDate ? new Date(task.startDate).toISOString().split('T')[0] : "");
    setTaskEndDate(task.endDate ? new Date(task.endDate).toISOString().split('T')[0] : "");
    
    try {
      const response = await fetch(`/api/tasks/${task.id}/rooms`);
      if (response.ok) {
        const taskRooms = await response.json();
        setSelectedRoomIds(taskRooms.map((tr: any) => tr.roomId));
      }
    } catch (error) {
      console.error("Failed to fetch task rooms:", error);
    }
    
    setAddTaskDialogOpen(true);
  };

  const handleCreateTask = async () => {
    if (!currentProject || !taskName || !taskPhaseId) return;
    
    if (editingTask) {
      const data: any = {
        id: editingTask.id,
        name: taskName,
        description: taskDescription,
        phaseId: taskPhaseId,
        status: taskStatus,
        isDiy,
        diySavings: isDiy ? diySavings || "0" : "0",
      };

      if (taskStartDate) data.startDate = new Date(taskStartDate).toISOString();
      if (taskEndDate) data.endDate = new Date(taskEndDate).toISOString();

      try {
        await updateTaskMutation.mutateAsync(data);
        
        const existingRooms = await fetch(`/api/tasks/${editingTask.id}/rooms`).then(r => r.json());
        const existingRoomIds = existingRooms.map((tr: any) => tr.roomId);
        
        const roomsToAdd = selectedRoomIds.filter(id => !existingRoomIds.includes(id));
        const roomsToRemove = existingRoomIds.filter((id: string) => !selectedRoomIds.includes(id));
        
        await Promise.all([
          ...roomsToAdd.map(roomId => 
            fetch(`/api/tasks/${editingTask.id}/rooms`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ roomId }),
              credentials: 'include',
            })
          ),
          ...roomsToRemove.map((roomId: string) => {
            const roomToDelete = existingRooms.find((r: any) => r.roomId === roomId);
            if (roomToDelete) {
              return fetch(`/api/task-rooms/${roomToDelete.id}`, {
                method: 'DELETE',
                credentials: 'include',
              });
            }
            return Promise.resolve();
          }),
        ]);
        
        queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject.id, "tasks"] });
        queryClient.invalidateQueries({ queryKey: ["/api/tasks", editingTask.id, "rooms"] });
        
        toast({ title: "Task updated successfully" });
        setAddTaskDialogOpen(false);
      } catch (error) {
        console.error("Failed to update task:", error);
        toast({ title: "Failed to update task", variant: "destructive" });
      }
    } else {
      const data: any = {
        name: taskName,
        description: taskDescription,
        phaseId: taskPhaseId,
        projectId: currentProject.id,
        status: taskStatus,
        isDiy,
        diySavings: isDiy ? diySavings || "0" : "0",
        ideaIds: selectedIdeaIds,
      };

      if (taskStartDate) data.startDate = new Date(taskStartDate).toISOString();
      if (taskEndDate) data.endDate = new Date(taskEndDate).toISOString();

      const task = await createTaskMutation.mutateAsync(data);
      
      if (selectedRoomIds.length > 0) {
        await Promise.all(
          selectedRoomIds.map(roomId =>
            fetch(`/api/tasks/${task.id}/rooms`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ roomId }),
              credentials: 'include',
            })
          )
        );
      }
    }
  };
  
  const toggleIdeaSelection = (ideaId: string) => {
    setSelectedIdeaIds(prev => 
      prev.includes(ideaId)
        ? prev.filter(id => id !== ideaId)
        : [...prev, ideaId]
    );
  };


  if (loadingProjects) {
    return (
      <div className="flex flex-col gap-6 px-3 py-4 sm:px-6 sm:py-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <div className="space-y-4">
          <Skeleton className="h-8 w-32" />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loadingTasks) {
    return (
      <div className="flex flex-col gap-6 px-3 py-4 sm:px-6 sm:py-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <div className="space-y-4">
          <Skeleton className="h-8 w-32" />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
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
        <h1 className="text-3xl font-bold" data-testid="text-page-title">Tasks</h1>
        {currentProject && hasTasks && (
          <Button
            onClick={() => {
              resetTaskForm();
              setAddTaskDialogOpen(true);
            }}
            data-testid="button-add-task"
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Task
          </Button>
        )}
      </div>

      {!currentProject ? (
        null
      ) : hasTasks ? (
        <div className="project-card-grid" data-testid="task-card-grid">
          {taskList.map((task) => (
            <TaskCard 
              key={task.id} 
              task={task} 
              onViewIdeas={(t) => { setSelectedTask(t); setTaskIdeasDialogOpen(true); }}
            />
          ))}
        </div>
      ) : (
        <div className="py-12 text-center space-y-4 text-muted-foreground">
          <h2 className="text-xl font-semibold text-foreground">No tasks yet</h2>
          <p data-testid="text-empty-state">Break down the work by adding your first task.</p>
          <div className="flex justify-center">
            <Button
              onClick={() => {
                resetTaskForm();
                setAddTaskDialogOpen(true);
              }}
              data-testid="button-add-first-task"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Task
            </Button>
          </div>
        </div>
      )}

      <TaskPhotosDialog open={taskPhotosDialogOpen} onOpenChange={setTaskPhotosDialogOpen} task={selectedTask} />

      {currentProject && (
        <>
          <Dialog open={addTaskDialogOpen} onOpenChange={(open) => {
            setAddTaskDialogOpen(open);
            if (!open) {
              resetTaskForm();
            }
          }}>
            <DialogContent data-testid="dialog-add-task">
              <DialogHeader>
                <DialogTitle>{editingTask ? "Edit Task" : "Add New Task"}</DialogTitle>
                <DialogDescription>{editingTask ? "Update the task details" : "Create a new task for your renovation project"}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
            <div>
              <Label htmlFor="task-name">Task Name</Label>
              <Input
                id="task-name"
                value={taskName}
                onChange={(e) => setTaskName(e.target.value)}
                placeholder="Enter task name"
                data-testid="input-task-name"
              />
            </div>
            <div>
              <Label htmlFor="task-description">Description</Label>
              <Textarea
                id="task-description"
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
                placeholder="Enter task description"
                data-testid="input-task-description"
              />
            </div>
            <div>
              <Label htmlFor="task-phase">Phase</Label>
              <Select value={taskPhaseId} onValueChange={setTaskPhaseId}>
                <SelectTrigger data-testid="select-task-phase">
                  <SelectValue placeholder="Select a phase" />
                </SelectTrigger>
                <SelectContent>
                  {phases?.filter((phase) => !phase.isArchived).map((phase) => (
                    <SelectItem key={phase.id} value={phase.id}>
                      {phase.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="task-status">Status</Label>
              <div className="mb-3 space-y-2">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isDiy} onChange={(event) => setIsDiy(event.target.checked)} />DIY task</label>
                {isDiy && <div><Label htmlFor="task-diy-savings">Estimated DIY savings ($)</Label><Input id="task-diy-savings" type="number" min="0" step="0.01" value={diySavings} onChange={(event) => setDiySavings(event.target.value)} /></div>}
              </div>
              {editingTask && featuredProducts.filter((item) => item.taskId === editingTask.id).map((item) => <ProductPriceEditor key={item.id} item={item} />)}
              <Select value={taskStatus} onValueChange={setTaskStatus}>
                <SelectTrigger data-testid="select-task-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="task-start-date">Start Date</Label>
                <Input
                  id="task-start-date"
                  type="date"
                  value={taskStartDate}
                  onChange={(e) => setTaskStartDate(e.target.value)}
                  data-testid="input-task-start-date"
                />
              </div>
              <div>
                <Label htmlFor="task-end-date">End Date</Label>
                <Input
                  id="task-end-date"
                  type="date"
                  value={taskEndDate}
                  onChange={(e) => setTaskEndDate(e.target.value)}
                  data-testid="input-task-end-date"
                />
              </div>
              </div>
              
              {rooms && rooms.length > 0 && (
                <div>
                  <Label>Assign to Rooms (optional)</Label>
                  <p className="text-sm text-muted-foreground mb-2">
                    Select rooms where this task will be performed
                  </p>
                  <div className="space-y-2">
                    {rooms.map((room: any) => (
                      <div
                        key={room.id}
                        className="flex items-center space-x-2"
                        data-testid={`room-checkbox-${room.id}`}
                      >
                        <Checkbox
                          id={`room-${room.id}`}
                          checked={selectedRoomIds.includes(room.id)}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setSelectedRoomIds([...selectedRoomIds, room.id]);
                            } else {
                              setSelectedRoomIds(selectedRoomIds.filter(id => id !== room.id));
                            }
                          }}
                        />
                        <label
                          htmlFor={`room-${room.id}`}
                          className="text-sm font-medium leading-none cursor-pointer"
                        >
                          {room.name}
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {!editingTask && projectIdeas && projectIdeas.length > 0 && (
                <div>
                  <Label>Add Ideas</Label>
                  <p className="text-sm text-muted-foreground mb-2">
                    Select ideas to include in this task
                  </p>
                  <div className="space-y-2 max-h-48 overflow-y-auto border rounded-lg p-3">
                    {projectIdeas.map((idea) => (
                      <div
                        key={idea.id}
                        className="flex items-start space-x-2 p-2 rounded hover-elevate"
                        data-testid={`idea-checkbox-${idea.id}`}
                      >
                        <Checkbox
                          id={`idea-${idea.id}`}
                          checked={selectedIdeaIds.includes(idea.id)}
                          onCheckedChange={() => toggleIdeaSelection(idea.id)}
                        />
                        <div className="flex-1 space-y-1">
                          <label
                            htmlFor={`idea-${idea.id}`}
                            className="text-sm font-medium leading-none cursor-pointer"
                          >
                            {idea.title}
                          </label>
                          {idea.description && (
                            <p className="text-sm text-muted-foreground line-clamp-2">
                              {idea.description}
                            </p>
                          )}
                          {idea.estimatedCost && Number(idea.estimatedCost) > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Est. Cost: ${Number(idea.estimatedCost).toFixed(2)}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAddTaskDialogOpen(false)} data-testid="button-cancel-task">
                  Cancel
                </Button>
                <Button onClick={handleCreateTask} disabled={!taskName || !taskPhaseId} data-testid="button-save-task">
                  {editingTask ? "Update Task" : "Create Task"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <TaskIdeasDialog
            open={taskIdeasDialogOpen}
            onOpenChange={setTaskIdeasDialogOpen}
            task={selectedTask}
          />
        </>
      )}
    </div>
  );
}

function TaskPhotosDialog({ open, onOpenChange, task }: { open: boolean; onOpenChange: (open: boolean) => void; task: Task | null }) {
  const { data: mediaFeatures } = useShowcaseFeatures();
  const mediaAccept = mediaFeatures?.showcaseVideo ? "image/*,video/mp4,video/webm" : "image/*";
  const [files, setFiles] = useState<File[]>([]);
  const [photoType, setPhotoType] = useState<"before" | "after" | "none">("none");
  const [caption, setCaption] = useState("");
  const [featuredFile, setFeaturedFile] = useState<File | null>(null);
  const { toast } = useToast();
  const { data: photos = [] } = useQuery<TaskPhoto[]>({
    queryKey: ["/api/tasks", task?.id, "photos"],
    enabled: open && !!task,
  });

  const uploadPhotos = useMutation({
    mutationFn: async () => {
      if (!task) return;
      await Promise.all(files.map(async (file, index) => {
        const body = new FormData();
        body.append("photo", await prepareImageForUpload(file));
        body.append("caption", caption);
        body.append("photoType", photoType === "none" ? "" : photoType);
        body.append("order", String(photos.length + index));
        const response = await fetch(`/api/tasks/${task.id}/photos`, { method: "POST", credentials: "include", body });
        if (!response.ok) throw new Error("Failed to upload task photo");
      }));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", task?.id, "photos"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", task?.projectId, "task-photos"] });
      setFiles([]);
      setCaption("");
      toast({ title: "Task photos added" });
    },
    onError: () => toast({ title: "Failed to add task photos", variant: "destructive" }),
  });

  const uploadFeatured = useMutation({
    mutationFn: async () => {
      if (!task || !featuredFile) return;
      const body = new FormData();
      body.append("photo", await prepareImageForUpload(featuredFile));
      const response = await fetch(`/api/tasks/${task.id}/featured-photo`, { method: "POST", credentials: "include", body });
      if (!response.ok) throw new Error("Failed to upload featured photo");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", task?.projectId, "tasks"] });
      setFeaturedFile(null);
      toast({ title: "Task display image updated" });
    },
    onError: () => toast({ title: "Failed to update task display image", variant: "destructive" }),
  });

  const updatePhotoType = async (photo: TaskPhoto, value: string) => {
    await apiRequest("PATCH", `/api/task-photos/${photo.id}`, { photoType: value === "none" ? null : value });
    queryClient.invalidateQueries({ queryKey: ["/api/tasks", task?.id, "photos"] });
  };

  const deletePhoto = async (photo: TaskPhoto) => {
    await apiRequest("DELETE", `/api/task-photos/${photo.id}`);
    queryClient.invalidateQueries({ queryKey: ["/api/tasks", task?.id, "photos"] });
    queryClient.invalidateQueries({ queryKey: ["/api/projects", task?.projectId, "task-photos"] });
  };

  const addLink = async (url: string, featured: boolean) => {
    if (!task) return;
    if (featured) await apiRequest("PATCH", `/api/tasks/${task.id}`, { featuredPhotoUrl: url });
    else {
      const body = new FormData(); body.append("photoUrl", url); body.append("caption", caption); body.append("photoType", photoType === "none" ? "" : photoType);
      const response = await fetch(`/api/tasks/${task.id}/photos`, { method: "POST", credentials: "include", body });
      if (!response.ok) throw new Error((await response.json()).message ?? "Could not add media");
    }
    await Promise.all([["/api/tasks", task.id, "photos"], ["/api/projects", task.projectId, "tasks"], ["/api/projects", task.projectId, "task-photos"], ["/api/projects", task.projectId, "changes-summary"]].map(queryKey => queryClient.invalidateQueries({ queryKey })));
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Task media</DialogTitle>
          <DialogDescription>Choose featured media and add extra photos, videos, or links for {task?.name ?? "this task"}.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 rounded-lg border p-4">
            <div>
              <h3 className="font-medium">Featured display media</h3><MediaLinkControl onAdd={url => addLink(url, true)} />
              <p className="text-sm text-muted-foreground">Shows this task’s result on the task card, timeline, and project progress gallery.</p>
            </div>
            {task?.featuredPhotoUrl && <MediaDisplay url={task.featuredPhotoUrl} alt="Current task display" className="h-36 w-full rounded-lg object-cover" />}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1"><Label htmlFor="task-featured-photo">Choose display media</Label><Input id="task-featured-photo" type="file" accept={mediaAccept} onChange={(event) => setFeaturedFile(event.target.files?.[0] ?? null)} /></div>
              <Button onClick={() => uploadFeatured.mutate()} disabled={!featuredFile || uploadFeatured.isPending}><Upload data-icon="inline-start" />Update display image</Button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border p-4">
            <div>
              <h3 className="font-medium">Additional task media</h3><MediaLinkControl onAdd={url => addLink(url, false)} />
              <p className="text-sm text-muted-foreground">Upload multiple photos or videos together and optionally classify the batch.</p>
            </div>
            <Input type="file" accept={mediaAccept} multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} data-testid="input-task-photos" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>Photo type</Label><Select value={photoType} onValueChange={(value) => setPhotoType(value as typeof photoType)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="none">Unclassified</SelectItem><SelectItem value="before">Before</SelectItem><SelectItem value="after">After</SelectItem></SelectGroup></SelectContent></Select></div>
              <div><Label htmlFor="task-photo-caption">Caption</Label><Input id="task-photo-caption" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Optional shared caption" /></div>
            </div>
            <Button className="self-end" onClick={() => uploadPhotos.mutate()} disabled={!files.length || uploadPhotos.isPending}><Upload data-icon="inline-start" />Upload {files.length || ""} media</Button>
          </div>

          {photos.length > 0 && <div className="grid gap-4 sm:grid-cols-2">
            {photos.map((photo) => <Card key={photo.id} className="overflow-hidden"><MediaDisplay url={photo.photoUrl} alt={photo.caption || "Task photo"} className="h-40 w-full object-cover" /><CardContent className="flex flex-col gap-3 p-4"><p className="line-clamp-2 text-sm text-muted-foreground">{photo.caption || "No caption"}</p><div className="flex items-center gap-2"><Select value={photo.photoType || "none"} onValueChange={(value) => updatePhotoType(photo, value)}><SelectTrigger className="flex-1"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="none">Unclassified</SelectItem><SelectItem value="before">Before</SelectItem><SelectItem value="after">After</SelectItem></SelectGroup></SelectContent></Select><Button variant="ghost" size="icon" onClick={() => deletePhoto(photo)} aria-label="Delete photo"><Trash2 /></Button></div></CardContent></Card>)}
          </div>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TaskIdeasDialog({ open, onOpenChange, task }: { open: boolean; onOpenChange: (open: boolean) => void; task: Task | null }) {
  const { toast } = useToast();
  const [showAddIdeas, setShowAddIdeas] = useState(false);
  const [selectedNewIdeaIds, setSelectedNewIdeaIds] = useState<string[]>([]);

  const { data: projectIdeas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", task?.projectId, "ideas"],
    enabled: !!task && (open || showAddIdeas),
  });
  const ideas = projectIdeas?.filter((idea) => idea.taskId === task?.id);

  const { data: featuredItems = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["/api/projects", task?.projectId, "featured-items"],
    enabled: !!task && open,
  });

  const availableIdeas = projectIdeas?.filter(
    (projectIdea) => !ideas?.some((idea) => idea.id === projectIdea.id)
  );

  const updateIdeaMutation = useMutation({
    mutationFn: async ({ ideaId, data }: { ideaId: string; data: { status?: string; actualCost?: string; taskId?: string | null } }) => {
      return apiRequest("PATCH", `/api/ideas/${ideaId}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", task?.id, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Idea updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update idea", variant: "destructive" });
    },
  });

  const handleRemoveIdea = (ideaId: string) => {
    updateIdeaMutation.mutate({ ideaId, data: { taskId: null } });
  };

  const handleAddIdeas = () => {
    if (selectedNewIdeaIds.length === 0) return;
    
    Promise.all(
      selectedNewIdeaIds.map(ideaId =>
        apiRequest("PATCH", `/api/ideas/${ideaId}`, { taskId: task?.id })
      )
    ).then(() => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", task?.id, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", task?.projectId, "ideas"] });
      setSelectedNewIdeaIds([]);
      setShowAddIdeas(false);
      toast({ title: "Ideas added to task" });
    }).catch(() => {
      toast({ title: "Failed to add ideas", variant: "destructive" });
    });
  };

  const toggleNewIdeaSelection = (ideaId: string) => {
    setSelectedNewIdeaIds(prev =>
      prev.includes(ideaId) ? prev.filter(id => id !== ideaId) : [...prev, ideaId]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[80vh] overflow-y-auto" data-testid="dialog-task-ideas">
        <DialogHeader>
          <DialogTitle>Manage Ideas for {task?.name}</DialogTitle>
          <DialogDescription>Add, remove, and update ideas associated with this task</DialogDescription>
        </DialogHeader>
        
        {!showAddIdeas ? (
          <>
            <div className="flex justify-end mb-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowAddIdeas(true)}
                data-testid="button-show-add-ideas"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Ideas
              </Button>
            </div>

            {ideas && ideas.length > 0 ? (
              <IdeaCardCollection>
                {(cardSize) => ideas.map((idea) => (
                  <div key={idea.id}>
                    <IdeaCard
                      size={cardSize}
                      showAdminControls
                      id={idea.id}
                      projectId={task?.projectId}
                      taskId={idea.taskId}
                      title={idea.title}
                      description={idea.description || ""}
                      imageUrls={idea.imageUrls}
                      status={idea.status as Status}
                      votes={safeVotes(idea.votes)}
                      actualCost={toNumberOrZero(idea.actualCost) || undefined}
                      isPublic={idea.isPublic}
                      isArchived={idea.isArchived}
                      verified={idea.verified}
                      featuredItems={featuredItems.filter((item) => item.ideaId === idea.id)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updateIdeaMutation.isPending}
                      onClick={() => handleRemoveIdea(idea.id)}
                      data-testid={`button-remove-idea-${idea.id}`}
                    >
                      Remove from task
                    </Button>
                  </div>
                ))}
              </IdeaCardCollection>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p>No ideas associated with this task yet.</p>
                <p className="text-sm mt-2">Click "Add Ideas" to get started.</p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-sm font-medium">Select Ideas to Add</h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setShowAddIdeas(false);
                  setSelectedNewIdeaIds([]);
                }}
                data-testid="button-cancel-add-ideas"
              >
                Cancel
              </Button>
            </div>

            {availableIdeas && availableIdeas.length > 0 ? (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {availableIdeas.map((idea) => (
                  <div
                    key={idea.id}
                    className="flex items-start space-x-2 p-3 rounded hover-elevate border"
                    data-testid={`add-idea-option-${idea.id}`}
                  >
                    <Checkbox
                      id={`new-idea-${idea.id}`}
                      checked={selectedNewIdeaIds.includes(idea.id)}
                      onCheckedChange={() => toggleNewIdeaSelection(idea.id)}
                    />
                    <div className="flex-1 space-y-1">
                      <label
                        htmlFor={`new-idea-${idea.id}`}
                        className="text-sm font-medium leading-none cursor-pointer"
                      >
                        {idea.title}
                      </label>
                      {idea.description && (
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {idea.description}
                        </p>
                      )}
                      {idea.estimatedCost && Number(idea.estimatedCost) > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Est. Cost: ${Number(idea.estimatedCost).toFixed(2)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p>No ideas available to add.</p>
              </div>
            )}

            {availableIdeas && availableIdeas.length > 0 && (
              <div className="flex justify-end gap-2 mt-4">
                <Button
                  onClick={handleAddIdeas}
                  disabled={selectedNewIdeaIds.length === 0}
                  data-testid="button-confirm-add-ideas"
                >
                  Add {selectedNewIdeaIds.length > 0 ? `(${selectedNewIdeaIds.length})` : ''} Ideas
                </Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TaskCard({ task, onViewIdeas }: { task: Task; onViewIdeas: (task: Task) => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";
  const { data: phases = [] } = useQuery<Phase[]>({ queryKey: ["/api/projects", task.projectId, "phases"] });
  const { data: roomSummary } = useQuery<FloorplanSummary>({ queryKey: ["/api/projects", task.projectId, "floorplan-rooms"] });
  const { data: assignedRooms = [], isLoading: loadingAssignments } = useQuery<{ id: string; roomId: string }[]>({ queryKey: ["/api/tasks", task.id, "rooms"] });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "tasks"] });
    await queryClient.invalidateQueries({ queryKey: ["/api/tasks", task.id] });
    await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "changes-summary"] });
  };
  const update = useMutation({
    mutationFn: (changes: Record<string, unknown>) => apiRequest("PATCH", `/api/tasks/${task.id}`, changes),
    onSuccess: refresh,
    onError: () => toast({ title: "Could not save task", variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/tasks/${task.id}`),
    onSuccess: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "ideas"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "featured-items"] });
    },
    onError: () => toast({ title: "Could not delete task", variant: "destructive" }),
  });
  const archive = useMutation({
    mutationFn: () => apiRequest("POST", `/api/tasks/${task.id}/${task.isArchived ? "unarchive" : "archive"}`),
    onSuccess: async () => {
      await refresh();
      toast({ title: task.isArchived ? "Task restored" : "Task archived" });
    },
    onError: (error: Error) => toast({ title: "Could not update task", description: error.message, variant: "destructive" }),
  });
  const roomUpdate = useMutation({
    mutationFn: async ({ roomId, checked }: { roomId: string; checked: boolean }) => {
      const assignment = assignedRooms.find(room => room.roomId === roomId);
      if (checked) await apiRequest("POST", `/api/tasks/${task.id}/rooms`, { roomId });
      else if (assignment) await apiRequest("DELETE", `/api/task-rooms/${assignment.id}`);
    },
    onSuccess: refresh,
    onError: () => toast({ title: "Could not update task rooms", variant: "destructive" }),
  });
  const { data: ideas } = useQuery<Idea[]>({
    queryKey: ["/api/tasks", task.id, "ideas"],
  });

  const { data: visibilityOverride } = useQuery<TaskVisibilityOverride | null>({
    queryKey: ["/api/tasks", task.id, "visibility-override"],
  });

  const { data: costs = [] } = useQuery<TaskCost[]>({
    queryKey: ["/api/tasks", task.id, "costs"],
  });

  const { data: taskVendors = [] } = useQuery<Vendor[]>({
    queryKey: ["/api/projects", task.projectId, "vendors"],
  });
  const vendorNameById = new Map(taskVendors.map(vendor => [vendor.id, vendor.businessName || vendor.contactName || "Vendor"]));

  return (
    <div className="project-card-slot"><Card className="public-address-card relative" data-testid={`card-task-${task.id}`}>
      <div className="absolute right-3 top-3 z-10 flex gap-2">
        <Button variant="outline" size="icon" aria-label={task.isArchived ? `Unarchive ${task.name}` : `Archive ${task.name}`} disabled={archive.isPending} data-testid={`button-archive-task-${task.id}`} onClick={() => archive.mutate()}>
          {task.isArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
        </Button>
        <Button variant="outline" size="icon" aria-label={`Delete ${task.name}`} disabled={remove.isPending} data-testid={`button-delete-task-${task.id}`} onClick={() => {
          if (confirm("Delete this task and its assigned ideas, photos, and costs?")) remove.mutate();
        }}><Trash2 className="size-4" /></Button>
      </div>
      <TaskMedia task={task} />
      <div className="public-address-story">
      <CardHeader className="py-3 sm:py-4">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-xl" data-testid={`text-task-name-${task.id}`}><InlineProjectField label="Task name" value={task.name} required onSave={name => update.mutateAsync({ name: name.trim() })}>{task.name}</InlineProjectField></CardTitle>
          {!!task.isArchived && <Badge variant="outline" data-testid={`badge-archived-task-${task.id}`}>Archived</Badge>}
        </div>
        <CardDescription data-testid={`text-task-description-${task.id}`}><InlineProjectField label="Task description" value={task.description ?? ""} multiline onSave={description => update.mutateAsync({ description })}>{task.description || "Add a description"}</InlineProjectField></CardDescription>
        <ShowcaseStory anchor={`card:${task.id}`} projectId={task.projectId} editable={!task.isArchived} />
      </CardHeader>
      <CardContent className="space-y-2 pb-3 sm:pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <InlineStatus label="Task status" value={task.status} disabled={update.isPending} onChange={status => update.mutate(status === "completed" ? { status, progress: 100 } : { status })} options={[{ value: "pending", label: "Pending" }, { value: "in_progress", label: "In Progress" }, { value: "completed", label: "Completed" }]} />
          <span className="whitespace-nowrap">
            <InlineProjectField label="Task progress" inputType="number" value={String(task.progress ?? 0)} onSave={progress => {
              const amount = Number(progress);
              if (!Number.isInteger(amount) || amount < 0 || amount > 100) return Promise.reject(new Error("Enter a percentage between 0 and 100"));
              return update.mutateAsync({ progress: amount });
            }}>Progress · {task.progress ?? 0}%</InlineProjectField>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onViewIdeas(task)} data-testid={`button-view-ideas-${task.id}`}>
            <ImageIcon className="h-4 w-4 mr-2" />
            View Ideas ({ideas?.length || 0})
          </Button>
          <AddTaskCostDialog
            trigger={<Button size="sm" variant="outline" data-testid={`button-add-cost-task-${task.id}`}>Add cost</Button>}
            projectId={task.projectId}
            defaultTaskId={task.id}
          />
        </div>
        {costs.length > 0 && (
          <div className="flex flex-col gap-1 text-sm" data-testid={`text-task-costs-${task.id}`}>
            {costs.map(cost => (
              <div key={cost.id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                  <span className="truncate text-foreground">{cost.description || "Task cost"}</span>
                  {cost.vendorId && vendorNameById.get(cost.vendorId) && (
                    <Badge variant="outline" className="gap-1 text-[10px] font-normal text-muted-foreground">
                      <Store className="size-3" aria-hidden="true" />
                      {vendorNameById.get(cost.vendorId)}
                    </Badge>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <BudgetEntryEditor entry={{ id: cost.id, type: "taskCost", label: cost.description || "Task cost", amount: Number(cost.amount) }} />
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-2 text-sm">
          <InlineStatus label="Task phase" value={task.phaseId} disabled={update.isPending} onChange={phaseId => update.mutate({ phaseId })} options={phases.map(phase => ({ value: phase.id, label: phase.name }))} />
          <span className="flex items-center gap-1 whitespace-nowrap">
            <InlineProjectField label="Task start date" inputType="date" value={task.startDate ? new Date(task.startDate).toISOString().slice(0, 10) : ""} onSave={startDate => update.mutateAsync({ startDate: startDate || null })}>{task.startDate ? format(new Date(task.startDate), "MMM d, yyyy") : "Start date"}</InlineProjectField>
            <span>–</span>
            <InlineProjectField label="Task end date" inputType="date" value={task.endDate ? new Date(task.endDate).toISOString().slice(0, 10) : ""} onSave={endDate => update.mutateAsync({ endDate: endDate || null })}>{task.endDate ? format(new Date(task.endDate), "MMM d, yyyy") : "End date"}</InlineProjectField>
          </span>
          <InlineProjectField label="DIY savings" inputType="number" value={String(task.diySavings ?? "0")} onSave={diySavings => {
            const amount = Math.max(0, Number(diySavings) || 0);
            return update.mutateAsync({ diySavings: String(amount), isDiy: amount > 0 });
          }}>{Number(task.diySavings ?? 0) > 0 ? `DIY savings · ${formatCurrency(Number(task.diySavings), currency)}` : "DIY savings · Off"}</InlineProjectField>
          {roomSummary?.rooms.map(room => <label key={room.id} className="flex items-center gap-1.5"><Checkbox checked={assignedRooms.some(assignment => assignment.roomId === room.id)} disabled={roomUpdate.isPending || loadingAssignments} onCheckedChange={checked => roomUpdate.mutate({ roomId: room.id, checked: checked === true })} />{room.name}</label>)}
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-1.5">
          <span className="text-xs font-medium text-muted-foreground">Sharing</span>
          <Switch aria-label={task.isPublic ? "Make task private" : "Make task public"} checked={task.isPublic} disabled={update.isPending} onCheckedChange={isPublic => update.mutate({ isPublic })} className="scale-90" />
        </div>
        <ItemVisibilitySettings
          inline
          compact
          open
          onClose={() => {}}
          type="task"
          item={task}
          override={visibilityOverride ?? null}
          projectId={task.projectId}
        />
      </CardContent>
      </div>
    </Card></div>
  );
}
