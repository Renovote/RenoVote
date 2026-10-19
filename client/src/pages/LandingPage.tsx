import { InlineProjectField } from "@/components/InlineProjectField";
import { ShowcaseStory, ShowcaseStoryContext } from "@/components/ShowcaseStory";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import type { ShowcaseCopy } from "@contracts/showcase";
import { ShowcaseNotes } from "@/components/ShowcaseNotes";
import { ApiError, fetchFresh } from "@/lib/queryClient";
import { ShowcaseLoadFailedScreen, ShowcaseUnavailableScreen } from "@/components/ErrorScreen";
import type { ShowcaseNote } from "@contracts/showcase";
import { PublicHeader } from "@/components/PublicHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShowcaseBudget } from "@/components/ShowcaseBudget";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { IdeaCardCollection } from "@/components/IdeaCardCollection";
import { IdeaCard } from "@/components/IdeaCard";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { 
  Phase, 
  Idea, 
  FloorplanRoom, 
  PhaseVisibilityOverride,
  IdeaVisibilityOverride,
  TaskVisibilityOverride,
  ProjectVisibilitySettings,
  Project,
  CostItem,
  Task,
  TaskCost,
  Vendor,
  FeaturedItem,
} from "@contracts/models";
import type { FloorplanSummary } from "@/types/floorplan";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import { Settings, CheckSquare } from "lucide-react";
import { cn, ensureArray, normalizeCostItems, safeAverage, toNumberOrZero } from "@/lib/utils";
import type { IdeaAssociations, PublicIdeaScore } from "@contracts/decisions";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { PublicFooter } from "@/components/PublicFooter";
import { ShowcaseTimeline } from "@/components/ShowcaseTimeline";
import { VendorCard } from "@/components/VendorCard";
import { FeaturedItemsCarousel } from "@/components/FeaturedItemsCarousel";
import { groupFeaturedItems } from "@/lib/featuredItemGrouping";
import { taskSavings } from "@/lib/taskSavings";
import { BeforeAfterGallery, type GalleryPhoto } from "@/components/BeforeAfterGallery";
import { ShowcaseVideoContext, ShowcaseVideoSurface } from "@/components/ShowcaseVideo";
import type { ShowcaseVideo } from "@contracts/showcase-video";
import { isVideoUrl } from "@contracts/media";
import { SHOWCASE_DEFAULT_DESCRIPTION, SHOWCASE_DEFAULT_TITLE } from "@contracts/showcase-defaults";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface LandingPageProps {
  projectId?: string;
  notes?: ShowcaseNote[];
  onNoteChange?: (note: ShowcaseNote) => void;
  onNoteSelect?: (id: string | null) => void;
  selectedNoteId?: string | null;
  onNoteDelete?: (id: string) => void;
  onNoteReattach?: () => void;
  onCopyChange?: (field: string, value: string) => void;
  onStoryChange?: (anchor: string, text: string) => void;
  onVideoChange?: (anchor: string, video: ShowcaseVideo | null) => void;
  onVideoUploaded?: (url: string) => void;
  editorOverrides?: ShowcaseCopy & { heroTitle?: string; heroDescription?: string; overviewTitle?: string; overviewDescription?: string; timelineTitle?: string; timelineDescription?: string; currentProgressTitle?: string; currentProgressDescription?: string; ideasTitle?: string; ideasDescription?: string; visibility?: Partial<ProjectVisibilitySettings> };
}

export default function LandingPage({ projectId, editorOverrides, notes, onNoteChange, onNoteSelect, selectedNoteId, onNoteDelete, onNoteReattach, onStoryChange, onCopyChange, onVideoChange, onVideoUploaded }: LandingPageProps = {}) {

  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const { inPreviewMode, embeddedPreview, showPrivateContent, onEditPhase, onEditIdea } = usePreviewMode();
  const { data: features } = useShowcaseFeatures(inPreviewMode);

  const { data: phases } = useQuery<Phase[]>({
    queryKey: projectId 
      ? (inPreviewMode ? ["/api/projects", projectId, "phases"] : ["/api/showcase", projectId, "phases"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode 
          ? `/api/projects/${projectId}/phases`
          : `/api/showcase/${projectId}/phases`;
        const res = await fetchFresh(endpoint);
        if (!res.ok) throw new Error("Failed to fetch phases");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: ideas } = useQuery<(Idea & Partial<IdeaAssociations> & PublicIdeaScore)[]>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId, "ideas"] : ["/api/showcase", projectId, "ideas"])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}/ideas`
          : `/api/showcase/${projectId}/ideas`;
        const res = await fetchFresh(endpoint);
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
        const res = await fetchFresh(endpoint);
        if (!res.ok) throw new Error("Failed to fetch floorplan rooms");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });
  const { data: floorplanBackground } = useQuery<{ effectiveFloorplanUrl: string | null }>({
    queryKey: [inPreviewMode ? "/api/projects" : "/api/showcase", projectId, "floorplan-background"],
    queryFn: async () => { const res = await fetchFresh(`${inPreviewMode ? "/api/projects" : "/api/showcase"}/${projectId}/floorplan-background`); if (!res.ok) throw new Error("Failed to fetch floorplan background"); return res.json(); },
    enabled: !!projectId,
  });
  const floorplanRooms = Array.isArray(floorplanData)
    ? ensureArray(floorplanData)
    : ensureArray((floorplanData as FloorplanSummary | undefined)?.rooms);
  const floorplanBackgroundUrl = floorplanBackground?.effectiveFloorplanUrl ?? null;
  const { data: brandingConfig } = useQuery<{ renovoteBranding: boolean }>({
    queryKey: ["/api/public/branding"],
    queryFn: async () => {
      const res = await fetchFresh("/api/public/branding");
      if (!res.ok) throw new Error("Failed to fetch branding config");
      return res.json();
    },
  });

  const { data: publicProject, error: projectError, refetch: refetchProject } = useQuery<Project>({
    queryKey: projectId
      ? (inPreviewMode ? ["/api/projects", projectId] : ["/api/showcase", projectId])
      : [],
    ...(projectId ? {
      queryFn: async () => {
        const endpoint = inPreviewMode
          ? `/api/projects/${projectId}`
          : `/api/showcase/${projectId}`;
        const res = await fetchFresh(endpoint);
        if (!res.ok) throw new ApiError(res.status, "Failed to fetch project");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: publicVendors = [] } = useQuery<Vendor[]>({
    queryKey: projectId ? (inPreviewMode ? ["/api/projects", projectId, "vendors"] : ["/api/showcase", projectId, "vendors"]) : [],
    queryFn: async () => {
      const response = await fetchFresh(inPreviewMode ? `/api/projects/${projectId}/vendors` : `/api/showcase/${projectId}/vendors`);
      if (!response.ok) throw new Error("Failed to fetch public vendors");
      return response.json();
    },
    enabled: !!projectId,
  });

  const { data: featuredItems = [] } = useQuery<FeaturedItem[]>({
    queryKey: projectId ? (inPreviewMode ? ["/api/projects", projectId, "featured-items"] : ["/api/showcase", projectId, "featured-items"]) : [],
    queryFn: async () => {
      const endpoint = inPreviewMode ? `/api/projects/${projectId}/featured-items` : `/api/showcase/${projectId}/featured-items`;
      const response = await fetchFresh(endpoint);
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
        const res = await fetchFresh(endpoint);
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
        const res = await fetchFresh(endpoint);
        if (!res.ok) throw new Error("Failed to fetch tasks");
        return res.json();
      }
    } : {}),
    enabled: !!projectId,
    retry: false,
  });

  const { data: publicTaskCosts } = useQuery<(TaskCost & { vendorName?: string | null })[]>({
    queryKey: ["/api/showcase", projectId, "task-costs"],
    queryFn: async () => { const res = await fetchFresh(`/api/showcase/${projectId}/task-costs`); if (!res.ok) throw new Error("Failed to fetch task costs"); return res.json(); },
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
      const res = await fetchFresh(endpoint);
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
      const res = await fetchFresh(`/api/projects/${projectId}/phase-visibility-overrides`);
      if (!res.ok) throw new Error("Failed to fetch phase overrides");
      return res.json();
    },
    enabled: !!projectId && inPreviewMode,
  });

  // Fetch all idea visibility overrides in preview mode
  const { data: ideaOverrides } = useQuery<IdeaVisibilityOverride[]>({
    queryKey: ["/api/projects", projectId, "idea-visibility-overrides"],
    queryFn: async () => {
      const res = await fetchFresh(`/api/projects/${projectId}/idea-visibility-overrides`);
      if (!res.ok) throw new Error("Failed to fetch idea overrides");
      return res.json();
    },
    enabled: !!projectId && inPreviewMode,
  });

  // Fetch all task visibility overrides in preview mode
  const { data: taskOverrides } = useQuery<TaskVisibilityOverride[]>({
    queryKey: ["/api/projects", projectId, "task-visibility-overrides"],
    queryFn: async () => {
      const res = await fetchFresh(`/api/projects/${projectId}/task-visibility-overrides`);
      if (!res.ok) throw new Error("Failed to fetch task overrides");
      return res.json();
    },
    enabled: !!projectId && inPreviewMode,
  });

  // Filter to only public items in preview mode (to match what public page shows)
  const publicPhases = useMemo(() => {
    if (phasesList.length === 0) return [];
    if (inPreviewMode && !showPrivateContent) {
      return phasesList.filter((phase) => phase?.isPublic);
    }
    // In actual public mode, backend already filtered to public only
    return phasesList;
  }, [phasesList, inPreviewMode, showPrivateContent]);

  const publicIdeas = useMemo(() => {
    if (ideasList.length === 0) return [];
    if (inPreviewMode && !showPrivateContent) {
      return ideasList.filter((idea) => idea?.isPublic);
    }
    // In actual public mode, backend already filtered to public only
    return ideasList;
  }, [ideasList, inPreviewMode, showPrivateContent]);

  const publicTasksList = useMemo(() => {
    if (!inPreviewMode || showPrivateContent) return tasksList;
    return tasksList.filter((task) => task?.isPublic);
  }, [tasksList, inPreviewMode, showPrivateContent]);

  const progressPhotos = useMemo<GalleryPhoto[]>(() => {
    const orderedTasks = [...publicTasksList].sort((a, b) =>
      new Date(a.startDate ?? a.endDate ?? 0).getTime() - new Date(b.startDate ?? b.endDate ?? 0).getTime());
    const photos: GalleryPhoto[] = publicProject?.startingImageUrl ? [{
      id: "project-start", title: "Project starting photo", type: "Start", url: publicProject.startingImageUrl,
    }] : [];
    orderedTasks.forEach((task, index) => {
      if (!task.featuredPhotoUrl) return;
      photos.push({
        id: task.id, title: task.name,
        phaseName: publicPhases.find((phase) => phase.id === task.phaseId)?.name,
        type: index === orderedTasks.length - 1 && orderedTasks.every((entry) => entry.status === "completed") ? "Finish" : "Progress",
        url: task.featuredPhotoUrl,
      });
    });
    return photos;
  }, [publicTasksList, publicProject?.startingImageUrl, publicPhases]);

  const publicCostItems = useMemo(() => {
    if (!inPreviewMode || showPrivateContent) return costItemsList;
    const visiblePhaseIds = new Set(publicPhases.map((phase) => phase.id));
    return costItemsList.filter((item) => visiblePhaseIds.has(item.phaseId));
  }, [costItemsList, publicPhases, inPreviewMode, showPrivateContent]);

  const normalizedPublicCostItems = normalizeCostItems(publicCostItems);
  const visibleFeaturedItems = useMemo(() => {
    if (!inPreviewMode || showPrivateContent) return featuredItems;
    const publicIdeaIds = new Set(publicIdeas.map((idea) => idea.id));
    return featuredItems.filter((item) => item.isPublic && publicIdeaIds.has(item.ideaId));
  }, [featuredItems, inPreviewMode, showPrivateContent, publicIdeas]);
  const featuredItemGroups = useMemo(() => groupFeaturedItems(
    visibleFeaturedItems,
    [...publicPhases].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0)),
    publicTasksList,
  ), [visibleFeaturedItems, publicPhases, publicTasksList]);
  const showPublicPrices = showPrivateContent || !inPreviewMode || effectiveGlobalSettings?.showPricesPublic !== false;

  // Helper function to get effective visibility settings for an item
  const getEffectiveVisibility = (
    itemId: string,
    type: 'phase' | 'task' | 'idea'
  ): { showPrice: boolean; showProgress?: boolean; showDates?: boolean } => {
    if (showPrivateContent || !inPreviewMode || !effectiveGlobalSettings) {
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
    } else if (type === 'task') {
      const override = taskOverrides?.find(o => o.taskId === itemId);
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

  const vendorCostSummaries = useMemo(() => {
    const map = new Map<string, { total: number; phaseTotals: Map<string, { phaseId: string; phaseName: string; total: number }> }>();
    for (const cost of taskCostsList) {
      if (!cost.vendorId) continue;
      const task = publicTasksList.find((candidate) => candidate.id === cost.taskId);
      const phase = task ? publicPhases.find((candidate) => candidate.id === task.phaseId) : undefined;
      if (!task || !phase) continue;
      const entry = map.get(cost.vendorId) ?? { total: 0, phaseTotals: new Map() };
      entry.total += toNumberOrZero(cost.amount);
      const phaseEntry = entry.phaseTotals.get(phase.id) ?? { phaseId: phase.id, phaseName: phase.name, total: 0 };
      phaseEntry.total += toNumberOrZero(cost.amount);
      entry.phaseTotals.set(phase.id, phaseEntry);
      map.set(cost.vendorId, entry);
    }
    return map;
  }, [taskCostsList, publicTasksList, publicPhases]);

  const costBreakdown = useMemo(() => sortedPhases.map((phase) => {
    const phaseItems = costItemsList.filter((item: any) => item?.phaseId === phase.id);
    const phaseTasks = publicTasksList.filter((task) => task?.phaseId === phase.id);
    const taskCosts = phaseTasks.flatMap((task) => taskCostsList.filter((cost: any) => cost?.taskId === task.id));
    const value = phaseItems.reduce((sum, item: any) => {
      const actual = toNumberOrZero(item?.actualCost);
      return sum + (actual > 0 ? actual : toNumberOrZero(item?.estimatedCost));
    }, 0) + taskCosts.reduce((sum, cost: any) => sum + toNumberOrZero(cost?.amount), 0);
    return { phase, phaseItems, phaseTasks, taskCosts, value };
  }), [sortedPhases, costItemsList, publicTasksList, taskCostsList]);

  // Room selection is a client-side presentation filter. Older ideas may not
  // have rooms, so keep them visible until the user selects a room.
  const filteredIdeas = useMemo(() => {
    if (selectedRooms.length === 0) return publicIdeas;
    return publicIdeas.filter((idea) => {
      const rooms = ensureArray<string>((idea as any).rooms);
      return rooms.length === 0 || rooms.some((room) => selectedRooms.includes(room));
    });
  }, [publicIdeas, selectedRooms]);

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
  const showGalleryHero = effectiveGlobalSettings?.heroDisplayMode === "gallery" && progressPhotos.length > 0;
  const checklist = PAGE_CHECKLISTS.LandingPage;
  const stories = editorOverrides?.stories ?? publicProject?.showcaseCopy?.stories ?? {};
  const videos = !inPreviewMode || features?.showcaseVideo ? editorOverrides?.videos ?? publicProject?.showcaseCopy?.videos ?? {} : {};
  const baseHeroVideo = publicProject?.featuredImageUrl && isVideoUrl(publicProject.featuredImageUrl) && (!inPreviewMode || features?.showcaseVideo) ? { url: publicProject.featuredImageUrl, autoplay: false, muted: true, loop: false, controls: true } : null;
  const effectiveVideos = { ...videos, "section:hero": videos["section:hero"] ?? baseHeroVideo };
  const theme = !inPreviewMode || features?.showcasePersonalization ? publicProject?.showcaseCopy?.theme : null;
  const editableCopy = (field: string, label: string, value: string, multiline = false) => onCopyChange
    ? <InlineProjectField label={label} value={value} multiline={multiline} required={!multiline} onSave={async next => onCopyChange(field, next)}>{value}</InlineProjectField>
    : value;
  const sectionStory = (section: string) => <ShowcaseStory anchor={`section:${section}`} projectId={projectId} editable={Boolean(onStoryChange)} label="The story behind it" />;

  // A shared link that doesn't lead to a public showcase gets an honest page, not
  // the placeholder copy below ("A home in the making") dressed up as a real one.
  if (!inPreviewMode && projectError) {
    const gone = projectError instanceof ApiError && (projectError.status === 404 || projectError.status === 403);
    return gone ? <ShowcaseUnavailableScreen /> : <ShowcaseLoadFailedScreen onRetry={() => void refetchProject()} />;
  }

  return (
    <ShowcaseVideoContext.Provider value={{ projectId, videos: effectiveVideos, onChange: features?.showcaseVideo ? onVideoChange : undefined, onUploaded: onVideoUploaded }}>
    <ShowcaseStoryContext.Provider value={{ stories, onChange: onStoryChange }}>
    <ShowcaseNotes key={projectId} notes={!inPreviewMode || features?.showcaseNotes ? notes ?? publicProject?.showcaseCopy?.notes ?? [] : []} onChange={onNoteChange} onSelect={onNoteSelect} selectedId={selectedNoteId} onDelete={onNoteDelete} onReattach={onNoteReattach} showPrivateBadge={inPreviewMode}>
    <div className="public-journal showcase-personalized relative min-h-screen bg-background" data-showcase-palette={theme?.palette} data-showcase-font={theme?.font}>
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
      <ShowcaseVideoSurface anchor="section:hero">
      {showGalleryHero ? (
        <div data-showcase-section="hero" className="mt-16">
          <BeforeAfterGallery progressPhotos={progressPhotos} />
        </div>
      ) : <section data-showcase-section="hero" className="public-journal-hero relative flex items-center justify-center overflow-hidden mt-16">
        <div 
          className="absolute inset-0 bg-cover bg-center"
          style={publicProject?.featuredImageUrl ? { backgroundImage: `url(${resolveAssetUrl(publicProject.featuredImageUrl)})` } : undefined}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/60" />
        
        <div className="relative z-10 max-w-5xl mx-auto px-4 text-center text-white sm:px-6">
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold mb-4 leading-tight">
            {editableCopy("heroTitle", "Showcase title", editorOverrides?.heroTitle ?? publicProject?.name ?? SHOWCASE_DEFAULT_TITLE)}
          </h1>
          <p className="text-xl md:text-2xl text-white/90 max-w-3xl mx-auto">
            {editableCopy("heroDescription", "Showcase description", editorOverrides?.heroDescription ?? publicProject?.description ?? SHOWCASE_DEFAULT_DESCRIPTION, true)}
          </p>
        </div>
      </section>}
      </ShowcaseVideoSurface>
      {effectiveVideos["section:hero"] && <div className="mx-auto max-w-5xl px-4 py-8 text-center">
        <h1 className="text-3xl font-bold">{editableCopy("heroTitle", "Showcase title", editorOverrides?.heroTitle ?? publicProject?.name ?? SHOWCASE_DEFAULT_TITLE)}</h1>
        <p className="mt-3 text-muted-foreground">{editableCopy("heroDescription", "Showcase description", editorOverrides?.heroDescription ?? publicProject?.description ?? SHOWCASE_DEFAULT_DESCRIPTION, true)}</p>
      </div>}

      {(showPrivateContent || effectiveGlobalSettings?.showProgressPublic) && sortedPhases.length > 0 && (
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
        {sectionStory("progress")}
        </section>
      )}

      <div className="mx-auto max-w-5xl px-4">{sectionStory("hero")}</div>
      {!showGalleryHero && <BeforeAfterGallery progressPhotos={progressPhotos} />}
      <div className="mx-auto max-w-5xl px-4">{sectionStory("before-after")}</div>

      {(showPrivateContent || effectiveGlobalSettings?.showVendorsPublic !== false) && publicVendors.length > 0 && (
      <section data-showcase-section="vendors" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">{editableCopy("overviewTitle", "Section heading", editorOverrides?.overviewTitle ?? publicProject?.showcaseCopy?.overviewTitle ?? "Vendors")}</h2>
          <p className="text-muted-foreground">{editableCopy("overviewDescription", "Section description", editorOverrides?.overviewDescription ?? publicProject?.showcaseCopy?.overviewDescription ?? "The people behind this renovation", true)}</p>
        </div>
        {sectionStory("vendors")}

        <div className="flex flex-wrap gap-4" data-testid="card-overview-vendors">
              {publicVendors.map((vendor) => {
                const summary = vendorCostSummaries.get(vendor.id);
                return (
                  <VendorCard
                    key={vendor.id}
                    vendor={vendor}
                    costSummary={summary ? { total: summary.total, phases: Array.from(summary.phaseTotals.values()) } : null}
                  />
                );
              })}
        </div>
      </section>
      )}

      <section data-showcase-section="costs" className="max-w-7xl mx-auto px-4 pb-16 sm:px-6">
        {sectionStory("costs")}
            <ShowcaseBudget
              estimatedBudget={publicProject?.estimatedBudget}
              actualBudget={publicProject?.actualBudget}
              showPrices={showPublicPrices}
              showItems={showPrivateContent || effectiveGlobalSettings?.showCostItemsPublic === true}
              phases={costBreakdown.map(({ phase, phaseItems, phaseTasks, taskCosts, value }) => ({
                id: phase.id,
                name: phase.name,
                total: value,
                diySavings: phaseTasks.reduce((sum, task) => {
                  if (!getEffectiveVisibility(task.id, "task").showPrice) return sum;
                  const products = visibleFeaturedItems.filter((item) => (item.taskId || publicIdeas.find((idea) => idea.id === item.ideaId)?.taskId) === task.id && getEffectiveVisibility(item.ideaId, "idea").showPrice);
                  return sum + taskSavings(task, products).confirmed;
                }, 0),
                projectedSavings: phaseTasks.reduce((sum, task) => {
                  if (!getEffectiveVisibility(task.id, "task").showPrice) return sum;
                  return sum + taskSavings(task, visibleFeaturedItems.filter((item) => (item.taskId || publicIdeas.find((idea) => idea.id === item.ideaId)?.taskId) === task.id && getEffectiveVisibility(item.ideaId, "idea").showPrice)).projected;
                }, 0),
                upcomingCosts: phaseItems.reduce((sum, item) => sum + (toNumberOrZero(item.actualCost) > 0 ? 0 : toNumberOrZero(item.estimatedCost)), 0) + phaseTasks.filter((task) => task.status !== "completed").reduce((sum, task) => sum + taskCosts.filter((cost) => cost.taskId === task.id).reduce((total, cost) => total + toNumberOrZero(cost.amount), 0), 0),
                groups: [
                  ...(phaseItems.length ? [{
                    id: phase.id,
                    name: "",
                    rows: phaseItems.map((item) => ({ id: item.id, name: item.description || item.category || "Cost item", amount: toNumberOrZero(item.actualCost) || toNumberOrZero(item.estimatedCost) })),
                    products: [],
                  }] : []),
                  ...phaseTasks.map((task) => ({
                    id: task.id,
                    name: task.name,
                    isDiy: task.isDiy,
                    showPrice: getEffectiveVisibility(task.id, "task").showPrice,
                    completed: task.status === "completed",
                    diySavings: task.isDiy && getEffectiveVisibility(task.id, "task").showPrice ? toNumberOrZero(task.diySavings) : 0,
                    rows: taskCosts.filter((cost) => cost.taskId === task.id).map((cost) => ({ id: cost.id, name: cost.description || "Task cost", amount: toNumberOrZero(cost.amount), vendorName: cost.vendorName })),
                    products: visibleFeaturedItems.filter((item) => {
                      const idea = publicIdeas.find((candidate) => candidate.id === item.ideaId);
                      return (item.taskId || idea?.taskId) === task.id;
                    }).map((item) => {
                      const idea = publicIdeas.find((candidate) => candidate.id === item.ideaId);
                      return { item, showPrice: idea ? getEffectiveVisibility(idea.id, "idea").showPrice : false };
                    }),
                  })).filter((group) => group.isDiy || group.rows.length > 0 || group.products.length > 0),
                ],
              }))}
            />
      </section>

      {(showPrivateContent || effectiveGlobalSettings?.showIdeasPublic !== false) && plannedIdeas.length > 0 && (
        <section data-showcase-section="ideas" className="max-w-7xl mx-auto px-4 pb-16 sm:px-6">
          <div className="mb-8">
            <h2 className="text-3xl font-bold mb-2">{editableCopy("ideasTitle", "Section heading", editorOverrides?.ideasTitle ?? publicProject?.showcaseCopy?.ideasTitle ?? "Renovation Ideas")}</h2>
            <p className="text-muted-foreground">{editableCopy("ideasDescription", "Section description", editorOverrides?.ideasDescription ?? publicProject?.showcaseCopy?.ideasDescription ?? "Ideas to explore as the renovation takes shape", true)}</p>
          </div>
        {sectionStory("ideas")}
          <IdeaCardCollection>
            {(cardSize) => plannedIdeas.map((idea) => {
              const visibility = getEffectiveVisibility(idea.id, "idea");
              const actualCost = toNumberOrZero((idea as any)?.actualCost);
              return <div className="w-full max-w-5xl" key={idea.id}><IdeaCard size={cardSize} showAdminControls={!!showPrivateContent} projectId={projectId} taskId={idea.taskId} isPublic={idea.isPublic} verified={idea.verified} id={idea.id} title={idea.title} description={idea.description || ""} imageUrls={idea.imageUrls || null} status={ideaStatus(idea) as any} scoreAverage={idea.scoreAverage ?? null} scoreCount={idea.scoreCount ?? 0} myScore={idea.myScore ?? null} categoryIds={idea.categoryIds} actualCost={actualCost > 0 ? actualCost : undefined} showPrice={visibility.showPrice} featuredItems={featuredItems.filter((item) => item.ideaId === idea.id)} rooms={ensureArray<string>((idea as any).rooms)} onRoomClick={toggleRoom} className="showcase-timeline-card" /></div>;
            })}
          </IdeaCardCollection>
        </section>
      )}

      {(showPrivateContent || effectiveGlobalSettings?.showIdeasPublic !== false) && visibleFeaturedItems.length > 0 && (
        <section data-showcase-section="featured-items" className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6">
          <div className="mb-8">
            <h2 className="mb-2 text-3xl font-bold">Featured Items</h2>
            <p className="text-muted-foreground">Products and materials considered for this renovation</p>
          </div>
        {sectionStory("featured-items")}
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
          <h2 className="text-3xl font-bold mb-2">{editableCopy("timelineTitle", "Section heading", editorOverrides?.timelineTitle ?? publicProject?.showcaseCopy?.timelineTitle ?? "Explore by Room")}</h2>
          <p className="text-muted-foreground">{editableCopy("timelineDescription", "Section description", editorOverrides?.timelineDescription ?? publicProject?.showcaseCopy?.timelineDescription ?? "Click on rooms to filter ideas by location", true)}</p>
        </div>
        {sectionStory("timeline")}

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
                        className={`absolute transform -translate-x-1/2 -translate-y-1/2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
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
      <section data-showcase-section="current-progress" className="max-w-7xl mx-auto px-4 pb-16 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">{editableCopy("currentProgressTitle", "Section heading", editorOverrides?.currentProgressTitle ?? publicProject?.showcaseCopy?.currentProgressTitle ?? "Current Progress")}</h2>
          <p className="text-muted-foreground">{editableCopy("currentProgressDescription", "Section description", editorOverrides?.currentProgressDescription ?? publicProject?.showcaseCopy?.currentProgressDescription ?? "Follow the renovation work currently underway", true)}</p>
        </div>
        {sectionStory("current-progress")}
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
            const taskIdeas = publicIdeas.filter((idea) => idea.taskId === task.id);
            const taskCard = <IdeaCard id={task.id} title={task.name} description={task.description || ""} imageUrls={taskImages} status={ideaStatus(task as any) as any} startDate={task.startDate ? new Date(task.startDate).toISOString() : null} endDate={task.endDate ? new Date(task.endDate).toISOString() : null} progress={task.progress} contextLabel={phaseName ? `Phase: ${phaseName}` : null} actualCost={disclosedCost || undefined} showVoting={false} showPrice={showPublicPrices} className="showcase-timeline-card" />;
            return {
              title: task.name,
              date: dateLabel,
              dateTime: hasValidTimelineDate ? timelineDate.toISOString() : null,
              isPending: ideaStatus(task as any) === "pending",
              isFuture,
              content: <Dialog>
                <DialogTrigger asChild>
                  <button type="button" className="block w-full max-w-2xl rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`button-timeline-task-${task.id}`}>
                    {taskCard}
                    <span className="mt-2 inline-flex text-sm font-medium text-primary">View {taskIdeas.length} {taskIdeas.length === 1 ? "idea" : "ideas"}</span>
                  </button>
                </DialogTrigger>
                <DialogContent className="showcase-personalized max-w-5xl" data-showcase-palette={theme?.palette} data-showcase-font={theme?.font} data-testid={`dialog-timeline-task-${task.id}`}>
                  <DialogHeader>
                    <DialogTitle>{task.name}</DialogTitle>
                    <DialogDescription>Ideas assigned to this task that are currently visible in the showcase.</DialogDescription>
                  </DialogHeader>
                  {taskIdeas.length > 0 ? <IdeaCardCollection>
                    {(cardSize) => taskIdeas.map((idea) => <IdeaCard size={cardSize} showAdminControls={!!showPrivateContent} projectId={projectId} taskId={idea.taskId} isPublic={idea.isPublic} verified={idea.verified} key={idea.id} id={idea.id} title={idea.title} description={idea.description || ""} imageUrls={idea.imageUrls || null} status={ideaStatus(idea) as any} scoreAverage={idea.scoreAverage ?? null} scoreCount={idea.scoreCount ?? 0} myScore={idea.myScore ?? null} categoryIds={idea.categoryIds} actualCost={toNumberOrZero(idea.actualCost) || undefined} rooms={ensureArray<string>((idea as any).rooms)} showPrice={getEffectiveVisibility(idea.id, "idea").showPrice} featuredItems={featuredItems.filter((item) => item.ideaId === idea.id)} />)}
                  </IdeaCardCollection> : <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No public ideas are assigned to this task.</p>}
                </DialogContent>
              </Dialog>,
            };
          })} />
        ) : (
          <Card><CardContent className="py-12 text-center text-muted-foreground">No tasks in progress</CardContent></Card>
        )}
      </section>

      <div className="mx-auto max-w-5xl px-4">{effectiveGlobalSettings?.showFooterPublic !== false && sectionStory("footer")}</div>
      <PublicFooter settings={effectiveGlobalSettings} showRenovoteCredit={(brandingConfig?.renovoteBranding ?? true) || effectiveGlobalSettings?.showRenovoteCredit !== false} />
    </div>
    </ShowcaseNotes>
    </ShowcaseStoryContext.Provider>
    </ShowcaseVideoContext.Provider>
  );
}
