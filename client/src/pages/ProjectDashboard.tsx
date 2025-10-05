import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { StatsCard } from "@/components/StatsCard";
import { PhaseCard } from "@/components/PhaseCard";
import { IdeaCard } from "@/components/IdeaCard";
import { FloorplanViewer } from "@/components/FloorplanViewer";
import { CostBreakdown } from "@/components/CostBreakdown";
import { AddIdeaDialog } from "@/components/AddIdeaDialog";
import { AddPhaseDialog } from "@/components/AddPhaseDialog";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import LandingPage from "./LandingPage";
import { ItemVisibilitySettings } from "@/components/ItemVisibilitySettings";
import { PublishDialog } from "@/components/PublishDialog";
import { VersionHistory } from "@/components/VersionHistory";
import type { PhaseVisibilityOverride, IdeaVisibilityOverride } from "@shared/schema";
import { Home, LayoutDashboard, Lightbulb, DollarSign, Map, Settings, LogOut, X, Filter, Upload, Eye, History, Camera, Loader2 } from "lucide-react";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import type { Project, Phase, Idea, FloorplanRoom, ProjectVisibilitySettings } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const menuItems = [
  { title: "Overview", icon: LayoutDashboard, id: "overview" },
  { title: "Ideas", icon: Lightbulb, id: "ideas" },
  { title: "Floorplan", icon: Map, id: "floorplan" },
  { title: "Budget", icon: DollarSign, id: "budget" },
  { title: "Publish", icon: Upload, id: "publish" },
];

export default function ProjectDashboard() {
  const [activeView, setActiveView] = useState("overview");
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [selectedPhase, setSelectedPhase] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<{
    type: "phase" | "idea";
    item: Phase | Idea;
    override: PhaseVisibilityOverride | IdeaVisibilityOverride | null;
  } | null>(null);
  const [visibilityDialogOpen, setVisibilityDialogOpen] = useState(false);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const { user } = useAuth();

  const { data: projects, isLoading: loadingProjects } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
    enabled: !!user,
  });

  const currentProject = projects?.[0];

  const { data: phases, isLoading: loadingPhases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas, isLoading: loadingIdeas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  const { data: floorplanRooms } = useQuery<FloorplanRoom[]>({
    queryKey: ["/api/projects", currentProject?.id, "floorplan-rooms"],
    enabled: !!currentProject,
  });

  const { data: visibilitySettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", currentProject?.id, "visibility-settings"],
    enabled: !!currentProject,
  });

  const { toast } = useToast();

  const updateVisibilitySettings = useMutation({
    mutationFn: async (settings: Partial<ProjectVisibilitySettings>) => {
      if (!currentProject?.id) throw new Error("No project selected");
      const response = await apiRequest("PUT", `/api/projects/${currentProject.id}/visibility-settings`, settings);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "visibility-settings"] });
      toast({ title: "Settings updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update settings", variant: "destructive" });
    },
  });

  const publishPhase = useMutation({
    mutationFn: async (phaseId: string) => {
      const response = await apiRequest("PATCH", `/api/phases/${phaseId}/visibility`, { isPublic: true });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "phases"] });
      toast({ title: "Phase published successfully" });
    },
    onError: () => {
      toast({ title: "Failed to publish phase", variant: "destructive" });
    },
  });

  const publishIdea = useMutation({
    mutationFn: async (ideaId: string) => {
      const response = await apiRequest("PATCH", `/api/ideas/${ideaId}/visibility`, { isPublic: true });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "ideas"] });
      toast({ title: "Idea published successfully" });
    },
    onError: () => {
      toast({ title: "Failed to publish idea", variant: "destructive" });
    },
  });

  const createSnapshot = useMutation({
    mutationFn: async () => {
      if (!currentProject?.id) throw new Error("No project selected");
      return await apiRequest("POST", `/api/projects/${currentProject.id}/publish`, { 
        description: "Manual snapshot" 
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "published-versions"] });
      toast({ 
        title: "Snapshot created successfully",
        description: "A new version has been saved."
      });
    },
    onError: () => {
      toast({ 
        title: "Failed to create snapshot", 
        variant: "destructive" 
      });
    },
  });

  const filteredIdeas = ideas?.filter((idea) => {
    if (selectedRoom && !idea.rooms?.includes(selectedRoom)) return false;
    if (selectedPhase && idea.phaseId !== selectedPhase) return false;
    return true;
  });

  const handleRoomClick = (room: string) => {
    setSelectedRoom(room === selectedRoom ? null : room);
    setActiveView("ideas");
  };

  const handlePhaseClick = (phaseId: string) => {
    setSelectedPhase(phaseId === selectedPhase ? null : phaseId);
    setActiveView("ideas");
  };

  const clearFilters = () => {
    setSelectedRoom(null);
    setSelectedPhase(null);
  };

  const style = {
    "--sidebar-width": "16rem",
  };

  const completedPhases = phases?.filter((p) => p.status === "completed").length || 0;
  const totalPhases = phases?.length || 0;
  const activeIdeas = ideas?.filter((i) => i.status !== "completed").length || 0;
  
  const totalEstimated = phases?.reduce((sum, p) => sum + Number(p.estimatedCost), 0) || 0;
  const totalActual = phases?.reduce((sum, p) => sum + Number(p.actualCost), 0) || 0;
  const totalProgress = phases?.length 
    ? Math.round(phases.reduce((sum, p) => sum + p.progress, 0) / phases.length)
    : 0;

  if (loadingProjects || !user) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Skeleton className="h-32 w-32 rounded-lg" />
      </div>
    );
  }

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <Sidebar>
          <SidebarHeader className="p-4 border-b">
            <div className="flex items-center gap-2">
              <Home className="h-5 w-5 text-primary" />
              <div>
                <h2 className="font-semibold">{currentProject?.name || "Ice House"}</h2>
                <p className="text-xs text-muted-foreground">Renovation Project</p>
              </div>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Navigation</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {menuItems.map((item) => (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        onClick={() => setActiveView(item.id)}
                        isActive={activeView === item.id}
                        data-testid={`sidebar-${item.id}`}
                      >
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <div className="p-4 border-t mt-auto">
            <Button 
              variant="ghost" 
              className="w-full justify-start" 
              onClick={() => window.location.href = "/api/logout"}
              data-testid="button-logout"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Logout
            </Button>
          </div>
        </Sidebar>

        <div className="flex flex-col flex-1 overflow-hidden">
          <header className="flex items-center justify-between p-4 border-b bg-background">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
            <ThemeToggle />
          </header>

          <main className="flex-1 overflow-auto p-6 bg-background">
            {activeView === "overview" && (
              <div className="space-y-6 max-w-screen-2xl mx-auto">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-3xl font-bold">Project Overview</h1>
                    <p className="text-muted-foreground">Track your renovation progress</p>
                  </div>
                  <div className="flex gap-2">
                    <AddPhaseDialog projectId={currentProject?.id} />
                    <AddIdeaDialog projectId={currentProject?.id} />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatsCard 
                    title="Total Budget" 
                    value={`$${Math.round(totalEstimated / 1000)}K`} 
                    icon={DollarSign} 
                  />
                  <StatsCard 
                    title="Completed" 
                    value={`${completedPhases}/${totalPhases}`} 
                    icon={Home} 
                    description="Phases" 
                  />
                  <StatsCard 
                    title="Active Ideas" 
                    value={String(activeIdeas)} 
                    icon={Lightbulb} 
                  />
                  <StatsCard 
                    title="Progress" 
                    value={`${totalProgress}%`} 
                    icon={LayoutDashboard} 
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <h2 className="text-xl font-semibold">Active Phases</h2>
                    {loadingPhases ? (
                      <Skeleton className="h-32 w-full rounded-lg" />
                    ) : phases && phases.length > 0 ? (
                      phases.slice(0, 3).map((phase) => (
                        <PhaseCard
                          key={phase.id}
                          id={phase.id}
                          projectId={currentProject?.id}
                          title={phase.name}
                          status={phase.status === "completed" ? "completed" : "in-progress"}
                          progress={phase.progress}
                          estimatedCost={Number(phase.estimatedCost)}
                          actualCost={Number(phase.actualCost)}
                          isPublic={phase.isPublic}
                          onClick={() => handlePhaseClick(phase.id)}
                        />
                      ))
                    ) : (
                      <p className="text-muted-foreground">No phases yet. Create one to get started!</p>
                    )}
                  </div>

                  {phases && phases.length > 0 && (
                    <CostBreakdown
                      items={phases.map((phase) => ({
                        category: phase.name,
                        estimated: Number(phase.estimatedCost),
                        actual: Number(phase.actualCost),
                      }))}
                    />
                  )}
                </div>
              </div>
            )}

            {activeView === "ideas" && (
              <div className="space-y-6 max-w-screen-2xl mx-auto">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-3xl font-bold">Renovation Ideas</h1>
                    <p className="text-muted-foreground">Browse and vote on design concepts</p>
                  </div>
                  <AddIdeaDialog projectId={currentProject?.id} />
                </div>

                <div className="flex items-center gap-3 p-4 bg-muted rounded-lg flex-wrap">
                  <Filter className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">Filters:</span>
                  
                  <div className="flex items-center gap-2">
                    <Label htmlFor="phase-filter" className="text-sm text-muted-foreground">Phase:</Label>
                    <Select value={selectedPhase || "_all"} onValueChange={(value) => setSelectedPhase(value === "_all" ? null : value)}>
                      <SelectTrigger id="phase-filter" className="w-[180px]" data-testid="select-filter-phase">
                        <SelectValue placeholder="All Phases" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_all">All Phases</SelectItem>
                        {phases?.map((phase) => (
                          <SelectItem key={phase.id} value={phase.id}>
                            {phase.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-2">
                    <Label htmlFor="room-filter" className="text-sm text-muted-foreground">Room:</Label>
                    <Select value={selectedRoom || "_all"} onValueChange={(value) => setSelectedRoom(value === "_all" ? null : value)}>
                      <SelectTrigger id="room-filter" className="w-[180px]" data-testid="select-filter-room">
                        <SelectValue placeholder="All Rooms" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_all">All Rooms</SelectItem>
                        {floorplanRooms?.map((room) => (
                          <SelectItem key={room.id} value={room.name}>
                            {room.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {(selectedRoom || selectedPhase) && (
                    <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters">
                      Clear All
                    </Button>
                  )}
                </div>

                {loadingIdeas ? (
                  <div className="columns-1 md:columns-2 lg:columns-3 xl:columns-4 gap-4">
                    <Skeleton className="h-64 w-full rounded-lg mb-4" />
                    <Skeleton className="h-64 w-full rounded-lg mb-4" />
                    <Skeleton className="h-64 w-full rounded-lg mb-4" />
                  </div>
                ) : filteredIdeas && filteredIdeas.length > 0 ? (
                  <div className="columns-1 md:columns-2 lg:columns-3 xl:columns-4 gap-4">
                    {filteredIdeas.map((idea) => {
                      const status = idea.status === "completed" ? "completed" 
                        : idea.status === "approved" ? "approved" 
                        : idea.status === "rejected" ? "rejected"
                        : "pending";
                      return (
                        <IdeaCard
                          key={idea.id}
                          id={idea.id}
                          projectId={currentProject?.id}
                          title={idea.title}
                          description={idea.description || ""}
                          imageUrl={idea.imageUrl || ""}
                          status={status}
                          votes={idea.votes}
                          estimatedCost={Number(idea.estimatedCost || 0)}
                          rooms={idea.rooms || []}
                          isPublic={idea.isPublic}
                          onRoomClick={handleRoomClick}
                        />
                      );
                    })}
                  </div>
                ) : selectedRoom || selectedPhase ? (
                  <div className="text-center p-8">
                    <p className="text-muted-foreground">No ideas match the selected filters.</p>
                    <Button variant="outline" className="mt-4" onClick={clearFilters}>Clear Filters</Button>
                  </div>
                ) : (
                  <p className="text-muted-foreground">No ideas yet. Add one to get started!</p>
                )}
              </div>
            )}

            {activeView === "floorplan" && (
              <div className="space-y-6 max-w-screen-2xl mx-auto">
                <div>
                  <h1 className="text-3xl font-bold">Interactive Floorplan</h1>
                  <p className="text-muted-foreground">Click room markers to filter ideas by room</p>
                </div>
                <FloorplanViewer projectId={currentProject?.id} onRoomClick={handleRoomClick} />
              </div>
            )}

            {activeView === "budget" && (
              <div className="space-y-6 max-w-screen-2xl mx-auto">
                <div>
                  <h1 className="text-3xl font-bold">Budget Analysis</h1>
                  <p className="text-muted-foreground">Track costs across all phases</p>
                </div>
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {loadingPhases ? (
                    <>
                      <Skeleton className="h-64 w-full rounded-lg" />
                      <Skeleton className="h-64 w-full rounded-lg" />
                    </>
                  ) : phases && phases.length > 0 ? (
                    phases.slice(0, 4).map((phase) => (
                      <CostBreakdown
                        key={phase.id}
                        title={phase.name}
                        items={[
                          { 
                            category: "Estimated", 
                            estimated: Number(phase.estimatedCost), 
                            actual: Number(phase.estimatedCost) 
                          },
                          { 
                            category: "Actual", 
                            estimated: Number(phase.actualCost), 
                            actual: Number(phase.actualCost) 
                          },
                        ]}
                      />
                    ))
                  ) : (
                    <p className="text-muted-foreground">No budget data yet.</p>
                  )}
                </div>
              </div>
            )}

            {activeView === "publish" && (
              <div className="flex h-full flex-col overflow-hidden">
                {/* Header */}
                <div className="mb-4 flex items-start justify-between">
                  <div>
                    <h1 className="text-2xl font-bold">Public Showcase Preview</h1>
                    <p className="text-sm text-muted-foreground">
                      Live preview of your public page • Click gear icons on items to customize visibility
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => setPublishDialogOpen(true)}
                      variant="default"
                      size="sm"
                      className="gap-2"
                      data-testid="button-publish-changes"
                    >
                      <Upload className="h-4 w-4" />
                      Publish Changes
                    </Button>
                    <Button
                      onClick={() => createSnapshot.mutate()}
                      variant="outline"
                      size="sm"
                      className="gap-2"
                      disabled={createSnapshot.isPending}
                      data-testid="button-create-snapshot"
                    >
                      {createSnapshot.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Camera className="h-4 w-4" />
                      )}
                      Snapshot
                    </Button>
                    {currentProject && (
                      <VersionHistory 
                        projectId={currentProject.id}
                        trigger={
                          <Button
                            variant="outline"
                            size="icon"
                            data-testid="button-version-history"
                          >
                            <History className="h-4 w-4" />
                          </Button>
                        }
                      />
                    )}
                    <Dialog open={visibilityDialogOpen} onOpenChange={setVisibilityDialogOpen}>
                      <DialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-2"
                          data-testid="button-visibility-settings"
                        >
                          <Settings className="h-4 w-4" />
                          Settings
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="sm:max-w-[500px]">
                        <DialogHeader>
                          <DialogTitle>Visibility Settings</DialogTitle>
                          <DialogDescription>
                            Control what appears on the public showcase
                          </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-6 py-4">
                          {/* Global Defaults Section */}
                          <div className="bg-card border rounded-lg p-4 space-y-4">
                            <div>
                              <h3 className="font-semibold mb-1">Defaults for New Items</h3>
                              <p className="text-xs text-muted-foreground">
                                These settings apply when you create new phases or ideas
                              </p>
                            </div>

                              <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                  <Label htmlFor="default-public" className="flex-1">
                                    <div className="text-sm">New items start public</div>
                                  </Label>
                                  <Switch
                                    id="default-public"
                                    checked={visibilitySettings?.defaultNewItemsPublic ?? false}
                                    onCheckedChange={(checked) => {
                                      updateVisibilitySettings.mutate({ defaultNewItemsPublic: checked });
                                    }}
                                    data-testid="switch-default-public"
                                  />
                                </div>

                                <div className="flex items-center justify-between">
                                  <Label htmlFor="default-show-prices" className="flex-1">
                                    <div className="text-sm">Show prices by default</div>
                                  </Label>
                                  <Switch
                                    id="default-show-prices"
                                    checked={visibilitySettings?.showPricesPublic ?? true}
                                    onCheckedChange={(checked) => {
                                      updateVisibilitySettings.mutate({ showPricesPublic: checked });
                                    }}
                                    data-testid="switch-show-prices"
                                  />
                                </div>

                                <div className="flex items-center justify-between">
                                  <Label htmlFor="default-show-progress" className="flex-1">
                                    <div className="text-sm">Show progress by default</div>
                                  </Label>
                                  <Switch
                                    id="default-show-progress"
                                    checked={visibilitySettings?.showProgressPublic ?? true}
                                    onCheckedChange={(checked) => {
                                      updateVisibilitySettings.mutate({ showProgressPublic: checked });
                                    }}
                                    data-testid="switch-show-progress"
                                  />
                                </div>

                                <div className="flex items-center justify-between">
                                  <Label htmlFor="default-show-dates" className="flex-1">
                                    <div className="text-sm">Show dates by default</div>
                                  </Label>
                                  <Switch
                                    id="default-show-dates"
                                    checked={visibilitySettings?.showDatesPublic ?? true}
                                    onCheckedChange={(checked) => {
                                      updateVisibilitySettings.mutate({ showDatesPublic: checked });
                                    }}
                                    data-testid="switch-show-dates"
                                  />
                                </div>
                              </div>
                            </div>

                          {/* Stats Section */}
                          {phases && ideas && (
                            <div className="bg-card border rounded-lg p-4 space-y-2">
                              <h3 className="font-semibold mb-2">Published Content</h3>
                              <div className="space-y-1 text-sm">
                                <div className="flex justify-between">
                                  <span className="text-muted-foreground">Public Phases:</span>
                                  <span className="font-medium">
                                    {phases.filter(p => p.isPublic).length} of {phases.length}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-muted-foreground">Public Ideas:</span>
                                  <span className="font-medium">
                                    {ideas.filter(i => i.isPublic).length} of {ideas.length}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Instructions */}
                          <div className="bg-muted/50 border rounded-lg p-4 space-y-2">
                            <h3 className="font-semibold text-sm">How to customize</h3>
                            <ul className="text-xs text-muted-foreground space-y-1">
                              <li>• Click gear icons on items in the preview to override their visibility</li>
                              <li>• Per-item overrides take precedence over these defaults</li>
                              <li>• Changes update instantly in the preview</li>
                            </ul>
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>

                {/* Content area */}
                <div className="flex flex-1 overflow-hidden">
                  {/* Preview */}
                  <div className="flex-1 overflow-auto border rounded-lg bg-background">
                    <PreviewModeContext.Provider
                      value={{
                        inPreviewMode: true,
                        onEditPhase: (phase, override) => {
                          setEditingItem({ type: "phase", item: phase, override: override || null });
                        },
                        onEditIdea: (idea, override) => {
                          setEditingItem({ type: "idea", item: idea, override: override || null });
                        },
                      }}
                    >
                      <LandingPage projectId={currentProject?.id} />
                    </PreviewModeContext.Provider>
                  </div>
                </div>

                {/* Item editing drawer */}
                {editingItem && (
                  <ItemVisibilitySettings
                    open={!!editingItem}
                    onClose={() => setEditingItem(null)}
                    type={editingItem.type}
                    item={editingItem.item}
                    override={editingItem.override}
                    projectId={currentProject?.id}
                  />
                )}

                {/* Publish Dialog */}
                {currentProject && (
                  <PublishDialog
                    projectId={currentProject.id}
                    open={publishDialogOpen}
                    onOpenChange={setPublishDialogOpen}
                  />
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
