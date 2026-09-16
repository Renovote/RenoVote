import { PublicHeader } from "@/components/PublicHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { IdeaCard } from "@/components/IdeaCard";
import { useState, useMemo, useEffect, type ReactNode } from "react";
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
  Task,
  TaskCost,
  TaskPhoto,
  Vendor,
  FeaturedItem,
} from "@contracts/models";
import type { FloorplanSummary } from "@/types/floorplan";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import { Settings, CheckSquare, DollarSign, ExternalLink } from "lucide-react";
import { cn, ensureArray, normalizeCostItems, safeAverage, safeVotes, toNumberOrZero } from "@/lib/utils";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { PublicFooter } from "@/components/PublicFooter";
import { ShowcaseTimeline } from "@/components/ShowcaseTimeline";
import { VendorCard } from "@/components/VendorCard";
import { FeaturedItemsCarousel } from "@/components/FeaturedItemsCarousel";
import { groupFeaturedItems } from "@/lib/featuredItemGrouping";
import { BeforeAfterGallery, type BeforeAfterPair } from "@/components/BeforeAfterGallery";

interface LandingPageProps {
  projectId?: string;
  editorOverrides?: { heroTitle?: string; heroDescription?: string; overviewTitle?: string; overviewDescription?: string; timelineTitle?: string; timelineDescription?: string; ideasTitle?: string; ideasDescription?: string; visibility?: Partial<ProjectVisibilitySettings> };
}

function OverviewSlot({ slots = 1, className, testId, children }: {
  slots?: 1 | 2 | 3;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("min-w-0", slots >= 2 && "md:col-span-2", slots === 3 && "lg:col-span-3", className)}
      data-overview-slots={slots}
      data-testid={testId}
    >
      {children}
    </div>
  );
}

export default function LandingPage({ projectId, editorOverrides }: LandingPageProps = {}) {

  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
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
  const { data: floorplanBackground } = useQuery<{ effectiveFloorplanUrl: string | null }>({
    queryKey: ["/api/showcase", projectId, "floorplan-background"],
    queryFn: async () => { const res = await fetch(`/api/showcase/${projectId}/floorplan-background`); if (!res.ok) throw new Error("Failed to fetch floorplan background"); return res.json(); },
    enabled: !!projectId,
  });
  const floorplanRooms = Array.isArray(floorplanData)
    ? ensureArray(floorplanData)
    : ensureArray((floorplanData as FloorplanSummary | undefined)?.rooms);
  const floorplanBackgroundUrl = floorplanBackground?.effectiveFloorplanUrl ?? null;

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

  const { data: publicVendors = [] } = useQuery<Vendor[]>({
    queryKey: projectId ? (inPreviewMode ? ["/api/projects", projectId, "vendors"] : ["/api/showcase", projectId, "vendors"]) : [],
    queryFn: async () => {
      const response = await fetch(inPreviewMode ? `/api/projects/${projectId}/vendors` : `/api/showcase/${projectId}/vendors`);
      if (!response.ok) throw new Error("Failed to fetch public vendors");
      return response.json();
    },
    enabled: !!projectId,
  });

  const { data: featuredItems = [] } = useQuery<FeaturedItem[]>({
    queryKey: projectId ? (inPreviewMode ? ["/api/projects", projectId, "featured-items"] : ["/api/showcase", projectId, "featured-items"]) : [],
    queryFn: async () => {
      const endpoint = inPreviewMode ? `/api/projects/${projectId}/featured-items` : `/api/showcase/${projectId}/featured-items`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error("Failed to fetch featured items");
      return response.json();
    },
    enabled: !!projectId,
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

  const { data: publicTaskPhotos = [] } = useQuery<TaskPhoto[]>({
    queryKey: projectId ? (inPreviewMode ? ["/api/projects", projectId, "task-photos"] : ["/api/showcase", projectId, "task-photos"]) : [],
    queryFn: async () => {
      const endpoint = inPreviewMode ? `/api/projects/${projectId}/task-photos` : `/api/showcase/${projectId}/task-photos`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error("Failed to fetch task photos");
      return response.json();
    },
    enabled: !!projectId,
  });

  const { data: publicTaskCosts } = useQuery<TaskCost[]>({
    queryKey: ["/api/showcase", projectId, "task-costs"],
    queryFn: async () => { const res = await fetch(`/api/showcase/${projectId}/task-costs`); if (!res.ok) throw new Error("Failed to fetch task costs"); return res.json(); },
    enabled: !!projectId,
  });

  const phasesList = ensureArray(phases);
  const ideasList = ensureArray(ideas);
  const costItemsList = ensureArray(publicCosts);
  const tasksList = ensureArray(publicTasks);
  const taskCostsList = ensureArray(publicTaskCosts);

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

  const beforeAfterPairs = useMemo<BeforeAfterPair[]>(() => publicTasksList.flatMap((task) => {
    const taskPhotos = publicTaskPhotos.filter((photo) => photo.taskId === task.id);
    const beforeUrls = taskPhotos.filter((photo) => photo.photoType === "before").map((photo) => photo.photoUrl);
    const afterUrls = taskPhotos.filter((photo) => photo.photoType === "after").map((photo) => photo.photoUrl);
    if (!beforeUrls.length || !afterUrls.length) return [];
    const phaseName = publicPhases.find((phase) => phase.id === task.phaseId)?.name;
    return [{ id: task.id, title: task.name, phaseName, beforeUrls, afterUrls }];
  }), [publicTasksList, publicTaskPhotos, publicPhases]);

  const publicCostItems = useMemo(() => {
    if (!inPreviewMode) return costItemsList;
    const visiblePhaseIds = new Set(publicPhases.map((phase) => phase.id));
    return costItemsList.filter((item) => visiblePhaseIds.has(item.phaseId));
  }, [costItemsList, publicPhases, inPreviewMode]);

  const normalizedPublicCostItems = normalizeCostItems(publicCostItems);
  const visibleFeaturedItems = useMemo(() => {
    if (!inPreviewMode) return featuredItems;
    const publicIdeaIds = new Set(publicIdeas.map((idea) => idea.id));
    return featuredItems.filter((item) => item.isPublic && publicIdeaIds.has(item.ideaId));
  }, [featuredItems, inPreviewMode, publicIdeas]);
  const featuredItemGroups = useMemo(() => groupFeaturedItems(
    visibleFeaturedItems,
    [...publicPhases].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0)),
    publicTasksList,
  ), [visibleFeaturedItems, publicPhases, publicTasksList]);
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

  const costBreakdown = useMemo(() => sortedPhases.map((phase) => {
    const phaseItems = costItemsList.filter((item: any) => item?.phaseId === phase.id);
    const phaseTasks = tasksList.filter((task) => task?.phaseId === phase.id);
    const taskCosts = phaseTasks.flatMap((task) => taskCostsList.filter((cost: any) => cost?.taskId === task.id));
    const value = phaseItems.reduce((sum, item: any) => {
      const actual = toNumberOrZero(item?.actualCost);
      return sum + (actual > 0 ? actual : toNumberOrZero(item?.estimatedCost));
    }, 0) + taskCosts.reduce((sum, cost: any) => sum + toNumberOrZero(cost?.amount), 0);
    return { phase, phaseItems, phaseTasks, taskCosts, value };
  }), [sortedPhases, costItemsList, tasksList, taskCostsList]);
  const costBreakdownMax = Math.max(...costBreakdown.map((entry) => entry.value), 0);

  // Filter ideas (no room filtering since ideas don't have rooms in schema)
  const filteredIdeas = useMemo(() => publicIdeas, [publicIdeas]);

  // Organize ideas by status
  // The API/database uses snake_case while a few older client fixtures use
  // kebab-case. Normalize at this boundary so public sections cannot silently
  // disappear when data comes from the real demo seed.
  const ideaStatus = (idea: Idea) => String(idea.status ?? "").replace(/_/g, "-");
  const timelineTasks = [...publicTasksList]
    .sort((a, b) => new Date(b.startDate ?? b.endDate ?? 0).getTime() - new Date(a.startDate ?? a.endDate ?? 0).getTime());
  const phaseTransitions = sortedPhases.length > 0 ? [
    {
      kind: "transition" as const,
      dateValue: sortedPhases[0].startDate,
      eyebrow: "Project started",
      title: `${sortedPhases[0].name} began`,
      description: sortedPhases[0].description || "The renovation plan begins here.",
    },
    ...sortedPhases.slice(1).map((phase, index) => {
      const previous = sortedPhases[index];
      return {
        kind: "transition" as const,
        dateValue: phase.startDate,
        eyebrow: "Phase transition",
        title: `${previous.name} complete · ${phase.name} started`,
        description: phase.description || `Work has moved from ${previous.name} into ${phase.name}.`,
      };
    }),
    {
      kind: "transition" as const,
      dateValue: sortedPhases[sortedPhases.length - 1].endDate,
      eyebrow: "Project complete",
      title: `${sortedPhases[sortedPhases.length - 1].name} complete · Renovation finished`,
      description: "The final details are in place and the renovation story is complete.",
    },
  ] : [];
  const progressEvents = [
    ...timelineTasks.map(task => ({ kind: "task" as const, dateValue: task.status === "completed" ? task.endDate : task.startDate, task })),
    ...phaseTransitions,
  ].sort((a, b) => new Date(a.dateValue ?? 0).getTime() - new Date(b.dateValue ?? 0).getTime());
  const overallProgress = Math.round(safeAverage(sortedPhases.map((phase) => (phase as any)?.progress)));
  const activePhase = sortedPhases.find((phase) => Number((phase as any)?.progress ?? 0) < 100) ?? sortedPhases.at(-1);
  const plannedIdeas = filteredIdeas.filter(idea => ideaStatus(idea) === "pending");
  const showGalleryHero = effectiveGlobalSettings?.heroDisplayMode === "gallery" && beforeAfterPairs.length > 0;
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
      {showGalleryHero ? (
        <div data-showcase-section="hero" className="mt-16">
          <BeforeAfterGallery pairs={beforeAfterPairs} />
        </div>
      ) : <section data-showcase-section="hero" className="public-journal-hero relative flex items-center justify-center overflow-hidden mt-16">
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
      </section>}

      {effectiveGlobalSettings?.showProgressPublic && sortedPhases.length > 0 && (
        <section
          data-showcase-section="progress"
          className={cn(
            "relative z-20 mx-auto w-full max-w-7xl px-4 sm:px-6",
            showGalleryHero ? "py-4" : "-mt-8",
          )}
        >
          <Card className="relative overflow-hidden border-primary/20 shadow-xl">
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-primary/10 via-background to-accent/10" aria-hidden="true" />
            <CardContent className="relative flex flex-col gap-3 p-4 sm:px-5 sm:py-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Overall progress</p>
                  {activePhase && <p className="truncate text-sm font-medium">{activePhase.name}</p>}
                </div>
                <div className="shrink-0 font-mono text-3xl font-bold tracking-tight" data-testid="text-overall-progress">
                  {overallProgress}<span className="text-base text-muted-foreground">%</span>
                </div>
              </div>
              <Progress value={overallProgress} className="h-2" aria-label={`Project ${overallProgress}% complete`} />
              <div className="hidden gap-2 sm:grid sm:grid-cols-3">
                {sortedPhases.map((phase) => {
                  const phaseProgress = Math.max(0, Math.min(100, Number((phase as any)?.progress ?? 0)));
                  return (
                    <div key={phase.id} className="flex min-w-0 items-center gap-2 rounded-lg border bg-background/70 p-2">
                      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-semibold text-primary">
                        {phaseProgress}%
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{phase.name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {phaseProgress >= 100 ? "Complete" : phaseProgress > 0 ? "In progress" : "Upcoming"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {!showGalleryHero && <BeforeAfterGallery pairs={beforeAfterPairs} />}

      {/* Project Overview Cards */}
      <section data-showcase-section="overview" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">{editorOverrides?.overviewTitle || "Project Overview"}</h2>
          <p className="text-muted-foreground">{editorOverrides?.overviewDescription || "Explore all aspects of this renovation"}</p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {effectiveGlobalSettings?.showVendorsPublic !== false && publicVendors.length > 0 && (
            <OverviewSlot slots={2} className="grid gap-4 md:grid-cols-2" testId="card-overview-vendors">
              {publicVendors.map((vendor) => <VendorCard key={vendor.id} vendor={vendor} />)}
            </OverviewSlot>
          )}

          {/* Budget Card */}
          <OverviewSlot slots={3}><Card className="h-full hover-elevate transition-all" data-testid="card-overview-budget">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Budget &amp; shared costs
              </CardTitle>
            </CardHeader>
            <CardContent>
              {showPublicPrices ? <div className="flex flex-col gap-4">
                <div><div className="text-2xl font-bold">${costBreakdown.reduce((sum, entry) => sum + entry.value, 0).toLocaleString()}</div><p className="text-sm text-muted-foreground">Shared cost by phase</p></div>
                {costBreakdown.length === 0 && <p className="text-sm text-muted-foreground">No shared cost data</p>}
              </div> : <><div className="text-2xl font-bold">Private</div><p className="text-sm text-muted-foreground">Budget details hidden</p></>}
              {effectiveGlobalSettings?.showCostItemsPublic === true && normalizedPublicCostItems.length + taskCostsList.length > 0 && (
                <div className="flex flex-col gap-2 pt-2">
                  <Accordion type="single" collapsible className="w-full" data-testid="costs-accordion">
                    {costBreakdown.map(({ phase, phaseItems, phaseTasks, taskCosts, value }) => (
                      <AccordionItem value={phase.id} key={phase.id}>
                        <AccordionTrigger className="py-3 text-sm hover:no-underline">
                          <span className="flex min-w-0 flex-1 flex-col gap-1.5 pr-3 text-left">
                            <span className="flex items-center justify-between gap-3">
                              <span className="truncate">{phase.name}</span>
                              <span className="shrink-0 font-mono text-xs font-semibold">{showPublicPrices ? `$${value.toLocaleString()}` : "Shared costs"}</span>
                            </span>
                            <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <span className="block h-full rounded-full bg-primary transition-all" style={{ width: `${showPublicPrices && costBreakdownMax > 0 ? Math.max(4, (value / costBreakdownMax) * 100) : 0}%` }} />
                            </span>
                          </span>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="overflow-hidden rounded-md border">
                            {phaseItems.map((item: any) => <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b px-3 py-2 text-sm" key={item.id}>
                              <div className="min-w-0">
                                <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Phase item</span>
                                <p className="truncate font-medium">{item.category || item.description || "Cost item"}</p>
                              </div>
                              <span className="font-mono text-xs font-semibold">{showPublicPrices ? `$${(toNumberOrZero(item.actualCost) || toNumberOrZero(item.estimatedCost)).toLocaleString()}` : "—"}</span>
                            </div>)}
                            {phaseTasks.some((task) => taskCosts.some((cost: any) => cost.taskId === task.id) || visibleFeaturedItems.some((item) => item.taskId === task.id)) && <div data-testid={`task-cost-groups-${phase.id}`}>
                              {phaseTasks.filter((task) => taskCosts.some((cost: any) => cost.taskId === task.id) || visibleFeaturedItems.some((item) => item.taskId === task.id)).map((task) => {
                                const taskItems = taskCosts.filter((cost: any) => cost.taskId === task.id);
                                const taskTotal = taskItems.reduce((sum, cost: any) => sum + toNumberOrZero(cost.amount), 0);
                                const taskFeaturedItems = visibleFeaturedItems.filter((item) => item.taskId === task.id);
                                return <div className="border-b last:border-b-0" key={task.id}>
                                  <div className="flex items-center justify-between gap-3 bg-muted/40 px-3 py-2 text-sm">
                                    <span className="truncate font-medium">{task.name}</span>
                                    <span className="shrink-0 font-mono text-xs font-semibold">{taskItems.length > 0 ? (showPublicPrices ? `$${taskTotal.toLocaleString()}` : "Shared costs") : `${taskFeaturedItems.length} featured`}</span>
                                  </div>
                                    {taskItems.map((cost: any) => <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t px-3 py-2 text-sm" key={cost.id}>
                                      <span className="truncate text-muted-foreground">{cost.description || "Task cost"}</span>
                                      <span className="font-mono text-xs">{showPublicPrices ? `$${toNumberOrZero(cost.amount).toLocaleString()}` : "—"}</span>
                                    </div>)}
                                    {taskFeaturedItems.length > 0 && <div>
                                      {taskFeaturedItems.map((item) => {
                                        const idea = publicIdeas.find((candidate) => candidate.id === item.ideaId);
                                        const showFeaturedPrice = idea ? getEffectiveVisibility(idea.id, "idea").showPrice : false;
                                        return <div key={item.id} className="flex items-center justify-between gap-3 border-t px-3 py-2">
                                          <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">{item.name}</p>
                                            <p className="truncate text-xs text-muted-foreground">{[item.retailerName, showFeaturedPrice && item.observedPrice ? `${item.currency ?? "USD"} ${toNumberOrZero(item.observedPrice).toLocaleString()}` : null, "Featured · not in budget"].filter(Boolean).join(" · ")}</p>
                                          </div>
                                          {item.sourceUrl && <Button variant="ghost" size="sm" className="shrink-0" asChild><a href={item.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink data-icon="inline-start" />View</a></Button>}
                                        </div>;
                                      })}
                                    </div>}
                                </div>;
                              })}
                            </div>}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </div>
              )}
              {showPublicPrices && !(effectiveGlobalSettings?.showCostItemsPublic === true && normalizedPublicCostItems.length + taskCostsList.length > 0) && costBreakdown.length > 0 && (
                <div className="flex flex-col gap-3 pt-2" data-testid="budget-phase-chart">
                  {costBreakdown.map(({ phase, value }) => <div key={phase.id} className="flex flex-col gap-1"><div className="flex items-center justify-between gap-2 text-xs"><span className="truncate">{phase.name}</span><span className="font-medium">${value.toLocaleString()}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${costBreakdownMax > 0 ? Math.max(4, (value / costBreakdownMax) * 100) : 0}%` }} /></div></div>)}
                </div>
              )}
            </CardContent>
          </Card></OverviewSlot>
        </div>
      </section>

      {effectiveGlobalSettings?.showIdeasPublic !== false && plannedIdeas.length > 0 && (
        <section data-showcase-section="ideas" className="max-w-7xl mx-auto px-4 pb-16 sm:px-6">
          <div className="mb-8">
            <h2 className="text-3xl font-bold mb-2">{editorOverrides?.ideasTitle || "Renovation Ideas"}</h2>
            <p className="text-muted-foreground">{editorOverrides?.ideasDescription || "Ideas to explore as the renovation takes shape"}</p>
          </div>
          <div className="flex flex-col items-center gap-6">
            {plannedIdeas.map((idea) => {
              const visibility = getEffectiveVisibility(idea.id, "idea");
              const actualCost = toNumberOrZero((idea as any)?.actualCost);
              return <div className="w-full max-w-5xl" key={idea.id}><IdeaCard id={idea.id} title={idea.title} description={idea.description || ""} imageUrls={idea.imageUrls || null} status="pending" votes={safeVotes(idea.votes)} actualCost={actualCost > 0 ? actualCost : undefined} showPrice={visibility.showPrice} featuredItems={featuredItems.filter((item) => item.ideaId === idea.id)} className="showcase-timeline-card" /></div>;
            })}
          </div>
        </section>
      )}

      {effectiveGlobalSettings?.showIdeasPublic !== false && visibleFeaturedItems.length > 0 && (
        <section data-showcase-section="featured-items" className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6">
          <div className="mb-8">
            <h2 className="mb-2 text-3xl font-bold">Featured Items</h2>
            <p className="text-muted-foreground">Products and materials considered for this renovation</p>
          </div>
          <div className="flex flex-col gap-12">
            {featuredItemGroups.map((group) => (
              <FeaturedItemsCarousel
                key={group.id}
                id={group.id}
                label={group.label}
                items={group.items}
                contextFor={(item) => {
                  const idea = publicIdeas.find((candidate) => candidate.id === item.ideaId);
                  const task = publicTasksList.find((candidate) => candidate.id === item.taskId);
                  return [idea?.title, task?.name].filter(Boolean).join(" · ") || undefined;
                }}
                showPriceFor={(item) => {
                  const idea = publicIdeas.find((candidate) => candidate.id === item.ideaId);
                  return idea ? getEffectiveVisibility(idea.id, "idea").showPrice : false;
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* Interactive Floorplan */}
      <section data-showcase-section="timeline" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">{editorOverrides?.timelineTitle || "Explore by Room"}</h2>
          <p className="text-muted-foreground">{editorOverrides?.timelineDescription || "Click on rooms to filter ideas by location"}</p>
        </div>

        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:p-6">
            <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
              <div
                className="absolute inset-0 bg-gradient-to-br from-muted/40 to-muted/20 border-2 border-muted-foreground/20 rounded-lg flex items-center justify-center bg-cover bg-center"
                style={floorplanBackgroundUrl ? { backgroundImage: `linear-gradient(hsl(var(--background) / .2), hsl(var(--background) / .2)), url(${resolveAssetUrl(floorplanBackgroundUrl)})` } : undefined}
              >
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

      {/* Current project work */}
      <section className="max-w-7xl mx-auto px-4 pb-16 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">Current Progress</h2>
          <p className="text-muted-foreground">Follow the renovation work currently underway</p>
        </div>
        {progressEvents.length > 0 ? (
          <ShowcaseTimeline data={progressEvents.map((event) => {
            const timelineDate = event.dateValue ? new Date(event.dateValue) : null;
            const hasValidTimelineDate = timelineDate && !Number.isNaN(timelineDate.getTime());
            const dateLabel = hasValidTimelineDate
              ? timelineDate.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
              : null;
            const isFuture = Boolean(hasValidTimelineDate && timelineDate.getTime() > Date.now());
            if (event.kind === "transition") return {
              title: event.title, date: dateLabel, dateTime: hasValidTimelineDate ? timelineDate.toISOString() : null, isFuture,
              content: <Card className="showcase-phase-milestone"><CardContent><CheckSquare /><div><p className="eyebrow">{event.eyebrow}</p><h3>{event.title}</h3><p>{event.description}</p></div></CardContent></Card>,
            };
            const task = event.task;
            const phaseName = publicPhases.find(phase => phase.id === task.phaseId)?.name ?? null;
            const taskImages = task.featuredPhotoUrl ? [task.featuredPhotoUrl] : null;
            const disclosedCost = taskCostsList.filter(cost => cost.taskId === task.id).reduce((sum, cost) => sum + toNumberOrZero(cost.amount), 0);
            return {
              title: task.name,
              date: dateLabel,
              dateTime: hasValidTimelineDate ? timelineDate.toISOString() : null,
              isPending: ideaStatus(task as any) === "pending",
              isFuture,
              content: <div className="max-w-2xl"><IdeaCard id={task.id} title={task.name} description={task.description || ""} imageUrls={taskImages} status={ideaStatus(task as any) as any} votes={0} startDate={task.startDate ? new Date(task.startDate).toISOString() : null} endDate={task.endDate ? new Date(task.endDate).toISOString() : null} progress={task.progress} contextLabel={phaseName ? `Phase: ${phaseName}` : null} actualCost={disclosedCost || undefined} showVoting={false} showPrice={showPublicPrices} className="showcase-timeline-card" /></div>,
            };
          })} />
        ) : (
          <Card><CardContent className="py-12 text-center text-muted-foreground">No tasks in progress</CardContent></Card>
        )}
      </section>

      <PublicFooter settings={effectiveGlobalSettings} />
    </div>
  );
}
