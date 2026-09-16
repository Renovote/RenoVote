import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useProject } from "@/contexts/ProjectContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Upload, DollarSign, Calendar, Image as ImageIcon, X, Edit, Settings, Trash2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ProductPriceEditor } from "@/components/ProductPriceEditor";
import type { FeaturedItem } from "@contracts/models";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import type { Phase, Task, TaskCost, Idea, TaskPhoto, TaskVisibilityOverride } from "@contracts/models";
import { ItemVisibilitySettings } from "@/components/ItemVisibilitySettings";
import type { FloorplanSummary } from "@/types/floorplan";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function TasksPage() {
  const [addTaskDialogOpen, setAddTaskDialogOpen] = useState(false);
  const [addCostDialogOpen, setAddCostDialogOpen] = useState(false);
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
  const [costDescription, setCostDescription] = useState("");
  const [costAmount, setCostAmount] = useState("");
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);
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

  const { data: verifiedIdeas } = useQuery<Idea[]>({
    queryKey: ["/api/projects", currentProject?.id, "verified-ideas"],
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
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "verified-ideas"] });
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

  const createCostMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const response = await fetch(`/api/tasks/${selectedTask?.id}/costs`, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error("Failed to add cost");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", selectedTask?.id, "costs"] });
      setAddCostDialogOpen(false);
      setCostDescription("");
      setCostAmount("");
      setReceiptFiles([]);
      setVendorId("");
      toast({ title: "Cost added successfully" });
    },
    onError: () => {
      toast({ title: "Failed to add cost", variant: "destructive" });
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

  const handleAddCost = () => {
    if (!selectedTask || !costDescription || !costAmount) return;

    const formData = new FormData();
    formData.append("description", costDescription);
    formData.append("amount", costAmount);
    if (vendorId) {
      formData.append("vendorId", vendorId);
    }
    receiptFiles.forEach(file => {
      formData.append("receipts", file);
    });

    createCostMutation.mutate(formData);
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
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p className="mb-4" data-testid="text-no-project">Create your first renovation project to get started!</p>
          <CreateProjectDialog 
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
        </div>
      ) : hasTasks ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {taskList.map((task) => (
            <TaskCard 
              key={task.id} 
              task={task} 
              onEdit={handleEditTask}
              onAddCost={(t) => { setSelectedTask(t); setAddCostDialogOpen(true); }}
              onViewIdeas={(t) => { setSelectedTask(t); setTaskIdeasDialogOpen(true); }}
              onManagePhotos={(t) => { setSelectedTask(t); setTaskPhotosDialogOpen(true); }}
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
                  {phases?.map((phase) => (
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
              
              {!editingTask && verifiedIdeas && verifiedIdeas.length > 0 && (
                <div>
                  <Label>Add Verified Ideas</Label>
                  <p className="text-sm text-muted-foreground mb-2">
                    Select ideas to include in this task
                  </p>
                  <div className="space-y-2 max-h-48 overflow-y-auto border rounded-lg p-3">
                    {verifiedIdeas.map((idea) => (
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

          <Dialog open={addCostDialogOpen} onOpenChange={setAddCostDialogOpen}>
            <DialogContent data-testid="dialog-add-cost">
              <DialogHeader>
                <DialogTitle>Add Cost & Receipt</DialogTitle>
                <DialogDescription>Record a cost for {selectedTask?.name}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
            <div>
              <Label htmlFor="cost-description">Description</Label>
              <Input
                id="cost-description"
                value={costDescription}
                onChange={(e) => setCostDescription(e.target.value)}
                placeholder="Enter cost description"
                data-testid="input-cost-description"
              />
            </div>
            <div>
              <Label htmlFor="cost-amount">Amount ($)</Label>
              <Input
                id="cost-amount"
                type="number"
                step="0.01"
                value={costAmount}
                onChange={(e) => setCostAmount(e.target.value)}
                placeholder="0.00"
                data-testid="input-cost-amount"
              />
            </div>
            <div>
              <Label htmlFor="vendor-select">Vendor (optional)</Label>
              <Select value={vendorId || "_none"} onValueChange={(value) => setVendorId(value === "_none" ? "" : value)}>
                <SelectTrigger id="vendor-select" data-testid="select-vendor">
                  <SelectValue placeholder="Select a vendor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No Vendor</SelectItem>
                  {vendors?.map((vendor) => (
                    <SelectItem key={vendor.id} value={vendor.id}>
                      {vendor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="receipt-file">Receipts (optional)</Label>
              <Input
                id="receipt-file"
                type="file"
                accept="image/*,.pdf"
                multiple
                onChange={(e) => setReceiptFiles(Array.from(e.target.files || []))}
                data-testid="input-receipt-file"
              />
              {receiptFiles.length > 0 && (
                <p className="text-xs text-muted-foreground mt-1">
                  {receiptFiles.length} file{receiptFiles.length > 1 ? 's' : ''} selected
                </p>
              )}
              </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAddCostDialogOpen(false)} data-testid="button-cancel-cost">
                  Cancel
                </Button>
                <Button onClick={handleAddCost} disabled={!costDescription || !costAmount} data-testid="button-save-cost">
                  Add Cost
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
        body.append("photo", file);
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
      body.append("photo", featuredFile);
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Task photos</DialogTitle>
          <DialogDescription>Manage the display image and mark gallery photos as before or after for {task?.name ?? "this task"}.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 rounded-lg border p-4">
            <div>
              <h3 className="font-medium">Featured display image</h3>
              <p className="text-sm text-muted-foreground">Used on the task card and timeline. It is separate from before-and-after photos.</p>
            </div>
            {task?.featuredPhotoUrl && <img src={resolveAssetUrl(task.featuredPhotoUrl)} alt="Current task display" className="h-36 w-full rounded-lg object-cover" />}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1"><Label htmlFor="task-featured-photo">Choose display image</Label><Input id="task-featured-photo" type="file" accept="image/*" onChange={(event) => setFeaturedFile(event.target.files?.[0] ?? null)} /></div>
              <Button onClick={() => uploadFeatured.mutate()} disabled={!featuredFile || uploadFeatured.isPending}><Upload data-icon="inline-start" />Update display image</Button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border p-4">
            <div>
              <h3 className="font-medium">Before-and-after collection</h3>
              <p className="text-sm text-muted-foreground">Upload multiple photos together and optionally classify the batch.</p>
            </div>
            <Input type="file" accept="image/*" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} data-testid="input-task-photos" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>Photo type</Label><Select value={photoType} onValueChange={(value) => setPhotoType(value as typeof photoType)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="none">Unclassified</SelectItem><SelectItem value="before">Before</SelectItem><SelectItem value="after">After</SelectItem></SelectGroup></SelectContent></Select></div>
              <div><Label htmlFor="task-photo-caption">Caption</Label><Input id="task-photo-caption" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Optional shared caption" /></div>
            </div>
            <Button className="self-end" onClick={() => uploadPhotos.mutate()} disabled={!files.length || uploadPhotos.isPending}><Upload data-icon="inline-start" />Upload {files.length || ""} photo{files.length === 1 ? "" : "s"}</Button>
          </div>

          {photos.length > 0 && <div className="grid gap-4 sm:grid-cols-2">
            {photos.map((photo) => <Card key={photo.id} className="overflow-hidden"><img src={resolveAssetUrl(photo.photoUrl)} alt={photo.caption || "Task photo"} className="h-40 w-full object-cover" /><CardContent className="flex flex-col gap-3 p-4"><p className="line-clamp-2 text-sm text-muted-foreground">{photo.caption || "No caption"}</p><div className="flex items-center gap-2"><Select value={photo.photoType || "none"} onValueChange={(value) => updatePhotoType(photo, value)}><SelectTrigger className="flex-1"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="none">Unclassified</SelectItem><SelectItem value="before">Before</SelectItem><SelectItem value="after">After</SelectItem></SelectGroup></SelectContent></Select><Button variant="ghost" size="icon" onClick={() => deletePhoto(photo)} aria-label="Delete photo"><Trash2 /></Button></div></CardContent></Card>)}
          </div>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TaskIdeasDialog({ open, onOpenChange, task }: { open: boolean; onOpenChange: (open: boolean) => void; task: Task | null }) {
  const { toast } = useToast();
  const [editingIdea, setEditingIdea] = useState<string | null>(null);
  const [actualCost, setActualCost] = useState("");
  const [ideaStatus, setIdeaStatus] = useState("");
  const [showAddIdeas, setShowAddIdeas] = useState(false);
  const [selectedNewIdeaIds, setSelectedNewIdeaIds] = useState<string[]>([]);

  const { data: ideas } = useQuery<Idea[]>({
    queryKey: ["/api/tasks", task?.id, "ideas"],
    enabled: !!task,
  });

  const { data: verifiedIdeas } = useQuery<Idea[]>({
    queryKey: ["/api/projects", task?.projectId, "verified-ideas"],
    enabled: !!task && showAddIdeas,
  });

  const availableIdeas = verifiedIdeas?.filter(
    (verifiedIdea) => !ideas?.some((idea) => idea.id === verifiedIdea.id)
  );

  const updateIdeaMutation = useMutation({
    mutationFn: async ({ ideaId, data }: { ideaId: string; data: { status?: string; actualCost?: string; taskId?: string | null } }) => {
      return apiRequest("PATCH", `/api/ideas/${ideaId}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", task?.id, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", task?.projectId, "verified-ideas"] });
      setEditingIdea(null);
      setActualCost("");
      setIdeaStatus("");
      toast({ title: "Idea updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update idea", variant: "destructive" });
    },
  });

  const startEditing = (idea: Idea) => {
    setEditingIdea(idea.id);
    setActualCost(idea.actualCost || "");
    setIdeaStatus(idea.status);
  };

  const handleSave = (ideaId: string) => {
    const data: any = {};
    if (ideaStatus) data.status = ideaStatus;
    if (actualCost) data.actualCost = actualCost;
    updateIdeaMutation.mutate({ ideaId, data });
  };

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
      queryClient.invalidateQueries({ queryKey: ["/api/projects", task?.projectId, "verified-ideas"] });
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
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto" data-testid="dialog-task-ideas">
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
              <div className="space-y-4">
                {ideas.map((idea) => (
                  <Card key={idea.id} data-testid={`card-idea-${idea.id}`}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-base">{idea.title}</CardTitle>
                        <div className="flex gap-2">
                          <Badge variant={idea.status === "completed" ? "default" : "secondary"}>
                            {idea.status}
                          </Badge>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleRemoveIdea(idea.id)}
                            data-testid={`button-remove-idea-${idea.id}`}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      {idea.description && (
                        <CardDescription>{idea.description}</CardDescription>
                      )}
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {idea.imageUrls && idea.imageUrls.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {idea.imageUrls.map((imageUrl, idx) => (
                            <img 
                              key={idx} 
                              src={resolveAssetUrl(imageUrl)} 
                              alt={`${idea.title} - Image ${idx + 1}`} 
                              className="w-full h-32 object-cover rounded" 
                            />
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <span className="text-muted-foreground">Estimated: </span>
                          <span className="font-medium">
                            ${idea.estimatedCost ? Number(idea.estimatedCost).toFixed(2) : "0.00"}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Actual: </span>
                          <span className="font-medium">
                            ${idea.actualCost ? Number(idea.actualCost).toFixed(2) : "—"}
                          </span>
                        </div>
                      </div>
                      
                      {editingIdea === idea.id ? (
                        <div className="space-y-3 pt-2 border-t">
                          <div>
                            <Label htmlFor={`status-${idea.id}`}>Status</Label>
                            <Select value={ideaStatus} onValueChange={setIdeaStatus}>
                              <SelectTrigger data-testid={`select-idea-status-${idea.id}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="pending">Pending</SelectItem>
                                <SelectItem value="in_progress">In Progress</SelectItem>
                                <SelectItem value="completed">Completed</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label htmlFor={`actual-cost-${idea.id}`}>Estimated Cost ($)</Label>
                            <Input
                              id={`actual-cost-${idea.id}`}
                              type="number"
                              step="0.01"
                              value={actualCost}
                              onChange={(e) => setActualCost(e.target.value)}
                              placeholder="0.00"
                              data-testid={`input-actual-cost-${idea.id}`}
                            />
                          </div>
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => handleSave(idea.id)} data-testid={`button-save-idea-${idea.id}`}>
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEditingIdea(null)}
                              data-testid={`button-cancel-edit-${idea.id}`}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => startEditing(idea)}
                          data-testid={`button-edit-idea-${idea.id}`}
                        >
                          Update Progress
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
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
                <p>No verified ideas available to add.</p>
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

function TaskCard({ task, onEdit, onAddCost, onViewIdeas, onManagePhotos }: { task: Task; onEdit: (task: Task) => void; onAddCost: (task: Task) => void; onViewIdeas: (task: Task) => void; onManagePhotos: (task: Task) => void }) {
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const { data: costs } = useQuery<TaskCost[]>({
    queryKey: ["/api/tasks", task.id, "costs"],
  });

  const { data: ideas } = useQuery<Idea[]>({
    queryKey: ["/api/tasks", task.id, "ideas"],
  });

  const { data: visibilityOverride } = useQuery<TaskVisibilityOverride | null>({
    queryKey: ["/api/tasks", task.id, "visibility-override"],
  });

  const totalCost = costs?.reduce((sum, cost) => sum + Number(cost.amount), 0) || 0;

  return (
    <Card data-testid={`card-task-${task.id}`}>
      {task.featuredPhotoUrl && <img src={resolveAssetUrl(task.featuredPhotoUrl)} alt="" className="aspect-[16/9] w-full rounded-t-xl object-cover" />}
      <CardHeader>
        <div className="flex items-start justify-between">
          <CardTitle className="text-lg" data-testid={`text-task-name-${task.id}`}>{task.name}</CardTitle>
          <Badge variant={task.status === "completed" ? "default" : "secondary"} data-testid={`badge-task-status-${task.id}`}>
            {task.status}
          </Badge>
        </div>
        {task.description && (
          <CardDescription data-testid={`text-task-description-${task.id}`}>{task.description}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {(task.startDate || task.endDate) && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Calendar className="h-4 w-4" />
            <span>
              {task.startDate && format(new Date(task.startDate), "MMM d")}
              {task.startDate && task.endDate && " - "}
              {task.endDate && format(new Date(task.endDate), "MMM d, yyyy")}
            </span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-muted-foreground" />
          <span className="font-semibold" data-testid={`text-task-ideas-${task.id}`}>{ideas?.length || 0} ideas</span>
        </div>
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <span className="font-semibold" data-testid={`text-task-total-${task.id}`}>${totalCost.toFixed(2)}</span>
          <span className="text-sm text-muted-foreground">({costs?.length || 0} costs)</span>
        </div>
      </CardContent>
      <CardFooter className="flex gap-2 flex-wrap">
        <Button size="sm" variant="outline" onClick={() => onEdit(task)} data-testid={`button-edit-task-${task.id}`}>
          <Edit className="h-4 w-4 mr-2" />
          Edit
        </Button>
        <Button size="sm" variant="outline" onClick={() => setVisibilityOpen(true)} data-testid={`button-task-visibility-${task.id}`}>
          <Settings data-icon="inline-start" />
          Sharing
        </Button>
        <Button size="sm" variant="outline" onClick={() => onViewIdeas(task)} data-testid={`button-view-ideas-${task.id}`}>
          <ImageIcon className="h-4 w-4 mr-2" />
          View Ideas
        </Button>
        <Button size="sm" variant="outline" onClick={() => onManagePhotos(task)} data-testid={`button-manage-photos-${task.id}`}>
          <ImageIcon data-icon="inline-start" />
          Photos
        </Button>
        <Button size="sm" variant="outline" onClick={() => onAddCost(task)} data-testid={`button-add-cost-${task.id}`}>
          <Upload className="h-4 w-4 mr-2" />
          Add Cost
        </Button>
      </CardFooter>
      <ItemVisibilitySettings
        open={visibilityOpen}
        onClose={() => setVisibilityOpen(false)}
        type="task"
        item={task}
        override={visibilityOverride ?? null}
        projectId={task.projectId}
      />
    </Card>
  );
}
