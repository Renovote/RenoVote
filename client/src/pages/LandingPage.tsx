import { PublicHeader } from "@/components/PublicHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { IdeaCard } from "@/components/IdeaCard";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { 
  Phase, 
  Idea, 
  FloorplanRoom, 
  PhaseVisibilityOverride,
  IdeaVisibilityOverride,
  ProjectVisibilitySettings,
  Project,
  CostItem,
  Task
} from "@contracts/models";
import type { FloorplanSummary } from "@/types/floorplan";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import { Settings, Home, LayoutDashboard, Calendar, CheckSquare, Lightbulb, Users, DollarSign, Receipt } from "lucide-react";
import { ensureArray, normalizeCostItems, safeAverage, safeVotes, toNumberOrZero } from "@/lib/utils";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { PublicFooter } from "@/components/PublicFooter";

type IdeaSection = "before" | "current" | "planned";

interface LandingPageProps {
  projectId?: string;
  editorOverrides?: { heroTitle?: string; heroDescription?: string; overviewTitle?: string; overviewDescription?: string; timelineTitle?: string; timelineDescription?: string; ideasTitle?: string; ideasDescription?: string; visibility?: Partial<ProjectVisibilitySettings> };
}

// Color palette for phases (since phases don't have a color property in the schema)
const PHASE_COLORS = [
  '#3b82f6', // blue
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#f59e0b', // amber
  '#10b981', // green
  '#06b6d4', // cyan
  '#f97316', // orange
  '#6366f1', // indigo
];

export default function LandingPage({ projectId, editorOverrides }: LandingPageProps = {}) {

  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<IdeaSection>("current");
  const [timelineDate, setTimelineDate] = useState<Date>(new Date());
  const { inPreviewMode, embeddedPreview, onEditPhase, onEditIdea } = usePreviewMode();

  const { data: phases } = useQuery<Phase[]>({
    queryKey: projectId 
      ? (inPreviewMode ? ["/api/projects", projectId, "phases"] : ["/api/showcase", projectId, "phases"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode 
          ? `/api/projects/${projectId}/phases`
          : `/api/showcase/${projectId}/phases`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error("Failed to fetch phases");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId, "ideas"] : ["/api/showcase", projectId, "ideas"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}/ideas`
          : `/api/showcase/${projectId}/ideas`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error("Failed to fetch ideas");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: floorplanData } = useQuery<FloorplanSummary | FloorplanRoom[]>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId, "floorplan-rooms"] : ["/api/showcase", projectId, "floorplan-rooms"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}/floorplan-rooms`
          : `/api/showcase/${projectId}/floorplan-rooms`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error("Failed to fetch floorplan rooms");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });
  const floorplanRooms = Array.isArray(floorplanData)
    ? ensureArray(floorplanData)
    : ensureArray((floorplanData as FloorplanSummary | undefined)?.rooms);

  const { data: publicProject } = useQuery<Project>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId] : ["/api/showcase", projectId])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}`
          : `/api/showcase/${projectId}`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error("Failed to fetch project");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: publicCosts } = useQuery<CostItem[]>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId, "cost-items"] : ["/api/showcase", projectId, "cost-items"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}/cost-items`
          : `/api/showcase/${projectId}/cost-items`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error("Failed to fetch cost items");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: publicTasks } = useQuery<Task[]>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId, "tasks"] : ["/api/showcase", projectId, "tasks"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}/tasks`
          : `/api/showcase/${projectId}/tasks`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error("Failed to fetch tasks");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const phasesList = ensureArray(phases);
  const ideasList = ensureArray(ideas);
  const costItemsList = ensureArray(publicCosts);
  const tasksList = ensureArray(publicTasks);

  // Fetch global visibility settings in preview mode
  const { data: globalSettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", projectId, "visibility-settings", inPreviewMode ? "preview" : "public"],
    queryFn: async () => {
      const endpoint = inPreviewMode
        ? `/api/projects/${projectId}/visibility-settings`
        : `/api/showcase/${projectId}/visibility-settings`;
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error("Failed to fetch showcase settings");
      return res.json();
    },
    enabled: !!projectId,
  });
  const effectiveGlobalSettings = globalSettings
    ? { ...globalSettings, ...editorOverrides?.visibility }
    : globalSettings;

  // Fetch all phase visibility overrides in preview mode
  const { data: phaseOverrides } = useQuery<PhaseVisibilityOverride[]>({
    queryKey: ["/api/projects", projectId, "phase-visibility-overrides"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/phase-visibility-overrides`);
      if (!res.ok) throw new Error("Failed to fetch phase overrides");
      return res.json();
    },
    enabled: !!projectId && inPreviewMode,
  });

  // Fetch all idea visibility overrides in preview mode
  const { data: ideaOverrides } = useQuery<IdeaVisibilityOverride[]>({
    queryKey: ["/api/projects", projectId, "idea-visibility-overrides"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/idea-visibility-overrides`);
      if (!res.ok) throw new Error("Failed to fetch idea overrides");
      return res.json();
    },
    enabled: !!projectId && inPreviewMode,
  });

  // Filter to only public items in preview mode (to match what public page shows)
  const publicPhases = useMemo(() => {
    if (phasesList.length === 0) return [];
    if (inPreviewMode) {
      // In preview mode, only show public items to match what public page will show
      return phasesList.filter((phase) => phase?.isPublic);
    }
    // In actual public mode, backend already filtered to public only
    return phasesList;
  }, [phasesList, inPreviewMode]);

  const publicIdeas = useMemo(() => {
    if (ideasList.length === 0) return [];
    if (inPreviewMode) {
      // In preview mode, only show public items to match what public page will show
      return ideasList.filter((idea) => idea?.isPublic);
    }
    // In actual public mode, backend already filtered to public only
    return ideasList;
  }, [ideasList, inPreviewMode]);

  const publicTasksList = useMemo(() => {
    if (!inPreviewMode) return tasksList;
    return tasksList.filter((task) => task?.isPublic);
  }, [tasksList, inPreviewMode]);

  const publicCostItems = useMemo(() => {
    if (!inPreviewMode) return costItemsList;
    const visiblePhaseIds = new Set(publicPhases.map((phase) => phase.id));
    return costItemsList.filter((item) => visiblePhaseIds.has(item.phaseId));
  }, [costItemsList, publicPhases, inPreviewMode]);

  const normalizedPublicCostItems = normalizeCostItems(publicCostItems);
  const showPublicPrices = !inPreviewMode || effectiveGlobalSettings?.showPricesPublic !== false;

  // Helper function to get effective visibility settings for an item
  const getEffectiveVisibility = (
    itemId: string,
    type: 'phase' | 'idea'
  ): { showPrice: boolean; showProgress?: boolean; showDates?: boolean } => {
    if (!inPreviewMode || !effectiveGlobalSettings) {
      // In public mode, always show everything since backend already filtered
      return { showPrice: true, showProgress: true, showDates: true };
    }

    // In preview mode, apply visibility settings to show owner what public will see
    if (type === 'phase') {
      const override = phaseOverrides?.find(o => o.phaseId === itemId);
      return {
        showPrice: override?.showPrice ?? effectiveGlobalSettings.showPricesPublic,
        showProgress: override?.showProgress ?? effectiveGlobalSettings.showProgressPublic,
        showDates: override?.showDates ?? effectiveGlobalSettings.showDatesPublic,
      };
    } else {
      // Ideas only have showPrice visibility (no showDates or showProgress)
      const override = ideaOverrides?.find(o => o.ideaId === itemId);
      return {
        showPrice: override?.showPrice ?? effectiveGlobalSettings.showPricesPublic,
      };
    }
  };

  const toggleRoom = (roomName: string) => {
    setSelectedRooms(prev =>
      prev.includes(roomName) 
        ? prev.filter(r => r !== roomName)
        : [...prev, roomName]
    );
  };

  // Sort timeline phases by start date
  const sortedPhases = useMemo(() => {
    if (publicPhases.length === 0) return [];
    return [...publicPhases]
      .filter((phase) => phase?.startDate && phase?.endDate) // Only show phases with dates
      .sort((a, b) => {
        const dateA = a.startDate ? new Date(a.startDate).getTime() : 0;
        const dateB = b.startDate ? new Date(b.startDate).getTime() : 0;
        return dateA - dateB;
      });
  }, [publicPhases]);

  // Calculate timeline range
  const timelineRange = useMemo(() => {
    if (sortedPhases.length === 0) return { start: new Date(), end: new Date() };
    
    const dates = sortedPhases.flatMap(p => [
      p.startDate ? new Date(p.startDate) : null,
      p.endDate ? new Date(p.endDate) : null
    ]).filter(d => d !== null) as Date[];
    
    if (dates.length === 0) return { start: new Date(), end: new Date() };
    
    return {
      start: new Date(Math.min(...dates.map(d => d.getTime()))),
      end: new Date(Math.max(...dates.map(d => d.getTime())))
    };
  }, [sortedPhases]);

  // Convert slider value to date
  const sliderToDate = (value: number) => {
    const range = timelineRange.end.getTime() - timelineRange.start.getTime();
    return new Date(timelineRange.start.getTime() + (range * value / 100));
  };

  // Convert date to slider value
  const dateToSlider = (date: Date) => {
    const range = timelineRange.end.getTime() - timelineRange.start.getTime();
    if (range === 0) return 50;
    const position = date.getTime() - timelineRange.start.getTime();
    return Math.max(0, Math.min(100, (position / range) * 100));
  };

  // Initialize slider to today's position
  const [sliderValue, setSliderValue] = useState(50);

  // Sync slider and date when timeline range changes
  useEffect(() => {
    if (sortedPhases.length === 0) return;
    
    const today = new Date();
    const { start, end } = timelineRange;
    
    // Clamp today to the available range
    const clampedDate = new Date(
      Math.max(start.getTime(), Math.min(today.getTime(), end.getTime()))
    );
    
    const newSliderValue = dateToSlider(clampedDate);
    setSliderValue(newSliderValue);
    setTimelineDate(clampedDate);
  }, [sortedPhases.length, timelineRange.start.getTime(), timelineRange.end.getTime()]);

  // Update timeline date when slider changes
  const handleSliderChange = (value: number[]) => {
    setSliderValue(value[0]);
    setTimelineDate(sliderToDate(value[0]));
  };

  // Calculate cumulative budget up to selected date
  const cumulativeBudget = useMemo(() => {
    return sortedPhases
      .filter((phase) => phase?.endDate && new Date(phase.endDate) <= timelineDate)
      .reduce((sum, phase) => sum + toNumberOrZero((phase as any)?.estimatedCost), 0);
  }, [sortedPhases, timelineDate]);

  // Calculate total budget from phases
  const totalBudget = useMemo(() => {
    if (sortedPhases.length === 0) return 0;
    return sortedPhases.reduce((sum, phase) => sum + toNumberOrZero((phase as any)?.estimatedCost), 0);
  }, [sortedPhases]);

  // Filter ideas (no room filtering since ideas don't have rooms in schema)
  const filteredIdeas = useMemo(() => publicIdeas, [publicIdeas]);

  // Organize ideas by status
  const beforeIdeas = filteredIdeas.filter(idea => idea.status === "completed");
  const currentIdeas = filteredIdeas.filter(idea => idea.status === "in-progress");
  const plannedIdeas = filteredIdeas.filter(idea => idea.status === "pending");
  const checklist = PAGE_CHECKLISTS.LandingPage;

  return (
    <div className="public-journal relative min-h-screen bg-background">
      <PublicHeader projectId={projectId} />

      {inPreviewMode && !embeddedPreview && (
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
      )}

      {/* Hero Section */}
      <section data-showcase-section="hero" className="public-journal-hero relative flex items-center justify-center overflow-hidden mt-16">
        <div 
          className="absolute inset-0 bg-cover bg-center"
          style={publicIdeas[0]?.imageUrls?.[0] ? { backgroundImage: `url(${resolveAssetUrl(publicIdeas[0].imageUrls[0])})` } : undefined}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/60" />
        
        <div className="relative z-10 max-w-5xl mx-auto px-4 text-center text-white sm:px-6">
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold mb-4 leading-tight">
            {editorOverrides?.heroTitle || publicProject?.name || 'A home in the making'}
          </h1>
          <p className="text-xl md:text-2xl text-white/90 max-w-3xl mx-auto">
            {editorOverrides?.heroDescription || publicProject?.description || 'The inspiration, the details, and the transformation.'}
          </p>
        </div>
      </section>

      {/* Project Overview Cards */}
      <section data-showcase-section="overview" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">{editorOverrides?.overviewTitle || "Project Overview"}</h2>
          <p className="text-muted-foreground">{editorOverrides?.overviewDescription || "Explore all aspects of this renovation"}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Project Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-project">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Home className="h-5 w-5" />
                Project
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">{publicProject?.name || "Renovation"}</div>
                <p className="text-sm text-muted-foreground line-clamp-2">{publicProject?.description || "Transform your space"}</p>
                {effectiveGlobalSettings?.showProgressPublic && sortedPhases.length > 0 && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-muted-foreground">Progress</span>
                      <span className="font-medium">{Math.round(safeAverage(sortedPhases.map((phase) => (phase as any)?.progress)))}%</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${Math.round(safeAverage(sortedPhases.map((phase) => (phase as any)?.progress)))}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Floorplan Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-floorplan">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <LayoutDashboard className="h-5 w-5" />
                Floorplan
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">{floorplanRooms.length} Rooms</div>
                <p className="text-sm text-muted-foreground">Interactive floor plan with room-based filtering</p>
                {floorplanRooms.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-3">
                    {floorplanRooms.slice(0, 3).map((room) => (
                      <Badge key={room.id} variant="secondary" className="text-xs">
                        {room.name}
                      </Badge>
                    ))}
                    {floorplanRooms.length > 3 && (
                      <Badge variant="secondary" className="text-xs">
                        +{floorplanRooms.length - 3} more
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Phases Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-phases">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Phases
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">{sortedPhases.length} Phases</div>
                <p className="text-sm text-muted-foreground">Timeline and milestones</p>
                {sortedPhases.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {sortedPhases.slice(0, 2).map((phase, index) => (
                      <div key={phase.id} className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: PHASE_COLORS[index % PHASE_COLORS.length] }} />
                        <span className="text-xs text-muted-foreground truncate">{phase.name}</span>
                      </div>
                    ))}
                    {sortedPhases.length > 2 && (
                      <p className="text-xs text-muted-foreground">+{sortedPhases.length - 2} more phases</p>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Tasks Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-tasks">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckSquare className="h-5 w-5" />
                Tasks
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">{publicTasksList.length} Tasks</div>
                <p className="text-sm text-muted-foreground">Project action items</p>
                {publicTasksList.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs text-muted-foreground">
                      {publicTasksList.filter((task) => task?.status === "completed").length} completed
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Ideas Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-ideas">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lightbulb className="h-5 w-5" />
                Ideas
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">{publicIdeas.length} Ideas</div>
                <p className="text-sm text-muted-foreground">Design concepts and changes</p>
                {publicIdeas.length > 0 && (
                  <div className="mt-3 text-xs text-muted-foreground space-y-1">
                    <div>{beforeIdeas.length} completed</div>
                    <div>{currentIdeas.length} in progress</div>
                    <div>{plannedIdeas.length} planned</div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Vendors Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-vendors">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Vendors
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">0 Vendors</div>
                <p className="text-sm text-muted-foreground">Trusted contractors and suppliers</p>
              </div>
            </CardContent>
          </Card>

          {/* Budget Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-budget">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Budget
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {showPublicPrices ? (
                  <>
                    <div className="text-2xl font-bold">
                      ${totalBudget.toLocaleString()}
                    </div>
                    <p className="text-sm text-muted-foreground">Total estimated cost</p>
                    {normalizedPublicCostItems.length > 0 && (
                      <div className="mt-3 text-xs text-muted-foreground">
                        {normalizedPublicCostItems.length} line items
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="text-2xl font-bold">Private</div>
                    <p className="text-sm text-muted-foreground">Budget details hidden</p>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Costs Card */}
          <Card className="hover-elevate transition-all" data-testid="card-overview-costs">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-5 w-5" />
                Costs
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-2xl font-bold">{normalizedPublicCostItems.length} Items</div>
                <p className="text-sm text-muted-foreground">Tracked expenses</p>
                {normalizedPublicCostItems.length > 0 && showPublicPrices && (
                  <div className="mt-3 text-xs text-muted-foreground">
                    ${normalizedPublicCostItems
                      .reduce((sum, item) => sum + (item.actual > 0 ? item.actual : item.estimated), 0)
                      .toLocaleString()} total
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Interactive Floorplan */}
      <section data-showcase-section="timeline" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">{editorOverrides?.timelineTitle || "Explore by Room"}</h2>
          <p className="text-muted-foreground">{editorOverrides?.timelineDescription || "Click on rooms to filter ideas by location"}</p>
        </div>

        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:p-6">
            <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
              <div className="absolute inset-0 bg-gradient-to-br from-muted/40 to-muted/20 border-2 border-muted-foreground/20 rounded-lg flex items-center justify-center">
                {floorplanRooms.length === 0 && (
                  <div className="text-muted-foreground text-sm">
                    Floorplan rooms will appear here
                  </div>
                )}
                {floorplanRooms.map((room) => {
                    const isSelected = selectedRooms.includes(room.name);
                    const x = toNumberOrZero((room as any)?.x);
                    const y = toNumberOrZero((room as any)?.y);
                    
                    return (
                      <button
                        key={room.id}
                        onClick={() => toggleRoom(room.name)}
                        className={`absolute transform -translate-x-1/2 -translate-y-1/2 px-4 py-2 rounded-lg text-sm font-medium transition-all hover-elevate ${
                          isSelected
                            ? 'bg-primary text-primary-foreground ring-2 ring-primary'
                            : 'bg-card border border-border hover:bg-accent'
                        }`}
                        style={{
                          left: `${x}%`,
                          top: `${y}%`,
                        }}
                        data-testid={`button-room-${room.name.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        {room.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              {selectedRooms.length > 0 && (
                <div className="mt-4 flex gap-2 flex-wrap">
                  <span className="text-sm text-muted-foreground">Filtering by:</span>
                  {selectedRooms.map(room => (
                    <Badge
                      key={room}
                      variant="default"
                      className="cursor-pointer"
                      onClick={() => toggleRoom(room)}
                      data-testid={`badge-selected-room-${room.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      {room} ×
                    </Badge>
                  ))}
                  <button
                    onClick={() => setSelectedRooms([])}
                    className="text-sm text-muted-foreground hover:text-foreground underline"
                    data-testid="button-clear-room-filters"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        </section>

      {/* Project Timeline Scrubber */}
      {sortedPhases && sortedPhases.length > 0 && (
        <section data-showcase-section="timeline" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
          <div className="mb-8">
            <h2 className="text-3xl font-bold mb-2">Project Timeline</h2>
            <p className="text-muted-foreground">
              Scrub through time to see the project evolve from {timelineRange.start.toLocaleDateString()} to {timelineRange.end.toLocaleDateString()}
            </p>
          </div>

          <Card>
            <CardContent className="p-4 sm:p-6 lg:p-8">
              <div className="space-y-6">
                {/* Timeline scrubber control */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {timelineRange.start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                    </span>
                    <div className="text-center">
                      <div className="font-semibold text-lg">
                        {timelineDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {timelineDate.toDateString() === new Date().toDateString() ? "Today" : "Selected Date"}
                      </div>
                    </div>
                    <span className="text-muted-foreground">
                      {timelineRange.end.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  
                  <Slider
                    value={[sliderValue]}
                    onValueChange={handleSliderChange}
                    max={100}
                    step={0.1}
                    className="w-full"
                    data-testid="slider-timeline"
                  />
                </div>

                {/* Horizontal phase bars */}
                <div className="relative min-h-[300px] border rounded-lg p-4 bg-muted/30 sm:p-6">
                  <div className="absolute left-4 right-4 top-1/2 h-0.5 bg-muted-foreground/20 sm:left-6 sm:right-6" />
                  
                  {sortedPhases.map((phase, index) => {
                    if (!phase.startDate || !phase.endDate) return null;
                    
                    const phaseStart = new Date(phase.startDate);
                    const phaseEnd = new Date(phase.endDate);
                    const totalRange = timelineRange.end.getTime() - timelineRange.start.getTime();
                    
                    // Guard against zero-length timeline
                    if (totalRange === 0) return null;
                    
                    // Calculate position and width as percentage
                    const startPercent = ((phaseStart.getTime() - timelineRange.start.getTime()) / totalRange) * 100;
                    const widthPercent = Math.max(2, ((phaseEnd.getTime() - phaseStart.getTime()) / totalRange) * 100); // Min 2% width for visibility
                    
                    // Determine if this phase is active, completed, or upcoming relative to selected date
                    const isBeforeSelected = phaseEnd < timelineDate;
                    const isAfterSelected = phaseStart > timelineDate;
                    const isActive = !isBeforeSelected && !isAfterSelected;
                    
                    return (
                      <div
                        key={phase.id}
                        className="absolute group/phase"
                        style={{
                          left: `${startPercent}%`,
                          width: `${widthPercent}%`,
                          top: `${40 + (index * 60)}px`
                        }}
                      >
                        {/* Phase bar */}
                        <div
                          className={`relative h-12 rounded-lg border-2 transition-all ${
                            isBeforeSelected
                              ? "bg-chart-3/30 border-chart-3"
                              : isActive
                              ? "bg-primary/30 border-primary"
                              : "bg-muted/50 border-muted-foreground/30"
                          }`}
                        >
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="text-xs font-semibold truncate px-2">
                              {phase.name}
                            </span>
                          </div>
                          
                          {/* Gear icon for preview mode */}
                          {inPreviewMode && onEditPhase && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditPhase(phase, null);
                              }}
                              className="absolute right-1 top-1 p-1 rounded bg-background/80 hover:bg-background border border-border hover-elevate opacity-0 group-hover/phase:opacity-100 transition-opacity"
                              data-testid={`button-edit-visibility-${phase.id}`}
                            >
                              <Settings className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        
                        {/* Phase label below bar */}
                        {getEffectiveVisibility(phase.id, 'phase').showPrice && (
                          <div className="mt-1 text-xs text-center text-muted-foreground">
                            ${toNumberOrZero((phase as any)?.estimatedCost).toLocaleString()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Budget summary */}
                <div className="flex items-center justify-between rounded-lg bg-muted/30 p-3 sm:p-4">
                  <div>
                    <div className="text-sm text-muted-foreground">Cumulative Budget (up to selected date)</div>
                    <div className="text-2xl font-bold">${cumulativeBudget.toLocaleString()}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-muted-foreground">Total Project Budget</div>
                    <div className="text-xl font-semibold">
                      ${sortedPhases
                        .reduce((sum, phase) => sum + toNumberOrZero((phase as any)?.estimatedCost), 0)
                        .toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {/* Before, Current, Planned Ideas */}
      <section data-showcase-section="ideas" className="max-w-7xl mx-auto px-4 pb-16 sm:px-6">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-3xl font-bold mb-2">{editorOverrides?.ideasTitle || "Renovation Ideas"}</h2>
            <p className="text-muted-foreground">{editorOverrides?.ideasDescription || "Browse ideas by project status"}</p>
          </div>
          <div className="flex gap-2">
            <Button
              variant={activeSection === "before" ? "default" : "outline"}
              onClick={() => setActiveSection("before")}
              data-testid="button-toggle-before"
            >
              Before
            </Button>
            <Button
              variant={activeSection === "current" ? "default" : "outline"}
              onClick={() => setActiveSection("current")}
              data-testid="button-toggle-current"
            >
              Current
            </Button>
            <Button
              variant={activeSection === "planned" ? "default" : "outline"}
              onClick={() => setActiveSection("planned")}
              data-testid="button-toggle-planned"
            >
              Planned
            </Button>
          </div>
        </div>

        <div>
          {/* Before Section */}
          {activeSection === "before" && (
            <div>
              <div className="mb-6">
                <h2 className="text-3xl font-bold mb-2">Before Renovation</h2>
                <p className="text-muted-foreground">
                  Original state and completed transformations
                </p>
              </div>
              {beforeIdeas.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {beforeIdeas.map((idea) => {
                    const visibility = getEffectiveVisibility(idea.id, 'idea');
                    const actualCost = toNumberOrZero((idea as any)?.actualCost);
                    return (
                      <IdeaCard
                        key={idea.id}
                        id={idea.id}
                        title={idea.title}
                        description={idea.description || ""}
                        imageUrls={idea.imageUrls || null}
                        status="completed"
                        votes={safeVotes(idea.votes)}
                        actualCost={actualCost > 0 ? actualCost : undefined}
                        showPrice={visibility.showPrice}
                      />
                    );
                  })}
                </div>
              ) : (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    No completed ideas yet
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* Current Section */}
          {activeSection === "current" && (
            <div>
              <div className="mb-6">
                <h2 className="text-3xl font-bold mb-2">Current Progress</h2>
                <p className="text-muted-foreground">
                  Ideas currently being implemented
                </p>
              </div>
              {currentIdeas.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {currentIdeas.map((idea) => {
                    const visibility = getEffectiveVisibility(idea.id, 'idea');
                    const actualCost = toNumberOrZero((idea as any)?.actualCost);
                    return (
                      <IdeaCard
                        key={idea.id}
                        id={idea.id}
                        title={idea.title}
                        description={idea.description || ""}
                        imageUrls={idea.imageUrls || null}
                        status="in-progress"
                        votes={safeVotes(idea.votes)}
                        actualCost={actualCost > 0 ? actualCost : undefined}
                        showPrice={visibility.showPrice}
                      />
                    );
                  })}
                </div>
              ) : (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    No ideas in progress
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* Planned Section */}
          {activeSection === "planned" && (
            <div>
              <div className="mb-6">
                <h2 className="text-3xl font-bold mb-2">Planned Ideas</h2>
                <p className="text-muted-foreground">
                  Future concepts and upcoming changes
                </p>
              </div>
              {plannedIdeas.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {plannedIdeas.map((idea) => {
                    const visibility = getEffectiveVisibility(idea.id, 'idea');
                    const actualCost = toNumberOrZero((idea as any)?.actualCost);
                    return (
                      <IdeaCard
                        key={idea.id}
                        id={idea.id}
                        title={idea.title}
                        description={idea.description || ""}
                        imageUrls={idea.imageUrls || null}
                        status="pending"
                        votes={safeVotes(idea.votes)}
                        actualCost={actualCost > 0 ? actualCost : undefined}
                        showPrice={visibility.showPrice}
                      />
                    );
                  })}
                </div>
              ) : (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    No planned ideas yet
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      </section>
      <PublicFooter settings={effectiveGlobalSettings} />
    </div>
  );
}
