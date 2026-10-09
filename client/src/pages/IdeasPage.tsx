import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { Phase, Idea, FeaturedItem, Category } from "@contracts/models";
import type { IdeaAssociations } from "@contracts/decisions";
import type { FloorplanSummary } from "@/types/floorplan";
import { IdeaCardCollection } from "@/components/IdeaCardCollection";
import { IdeaCard } from "@/components/IdeaCard";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { AddIdeaDialog } from "@/components/AddIdeaDialog";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Filter } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProject } from "@/contexts/ProjectContext";
import { ensureArray, toNumberOrZero } from "@/lib/utils";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function IdeasPage() {
  const [location] = useLocation();
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [selectedPhase, setSelectedPhase] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const { user } = useAuth();
  const { currentProject, isLoading: loadingProjects } = useProject();
  const checklist = PAGE_CHECKLISTS.IdeasPage;

  const { data: phases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", currentProject?.id, "phases"],
    enabled: !!currentProject,
  });

  const { data: ideas, isLoading: loadingIdeas } = useQuery<
    (Idea & IdeaAssociations)[]
  >({
    queryKey: ["/api/projects", currentProject?.id, "ideas"],
    enabled: !!currentProject,
  });

  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ["/api/projects", currentProject?.id, "categories"],
    enabled: !!currentProject,
  });

  const { data: featuredItems = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["/api/projects", currentProject?.id, "featured-items"],
    enabled: !!currentProject,
  });

  const { data: floorplanSummary } = useQuery<FloorplanSummary>({
    queryKey: ["/api/projects", currentProject?.id, "floorplan-rooms"],
    enabled: !!currentProject,
  });

  const phaseList = ensureArray(phases);
  const ideaList = ensureArray(ideas);
  const floorplanRooms = ensureArray(floorplanSummary?.rooms ?? []);
  const hasIdeas = ideaList.length > 0;

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const roomParam = searchParams.get("room");
    if (roomParam) {
      setSelectedRoom(decodeURIComponent(roomParam));
    } else {
      setSelectedRoom(null);
    }
  }, [location]);

  const filteredIdeas = ideaList.filter((idea) => {
    if (selectedRoom && !(idea as any).rooms?.includes(selectedRoom))
      return false;
    if (selectedCategory && !idea.categoryIds?.includes(selectedCategory)) return false;
    if (selectedPhase && (idea as any).phaseId !== selectedPhase) return false;
    return true;
  });

  const handleRoomClick = (room: string) => {
    setSelectedRoom(room === selectedRoom ? null : room);
  };

  const clearFilters = () => {
    setSelectedRoom(null);
    setSelectedPhase(null);
    setSelectedCategory(null);
  };

  return (
    <div className="journal-page">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div className="journal-heading">
        <div>
          <p className="eyebrow">COLLECT THE POSSIBILITIES</p>
          <h1>Renovation Ideas</h1>
          <p>
            A moodboard for the home you’re making. Score your favorites, edit,
            or explore.
          </p>
        </div>
        {currentProject && hasIdeas && (
          <AddIdeaDialog projectId={currentProject.id} />
        )}
      </div>

      {loadingProjects ? (
        <div className="photo-grid">
          <Skeleton className="h-64 w-full rounded-lg mb-4" />
          <Skeleton className="h-64 w-full rounded-lg mb-4" />
          <Skeleton className="h-64 w-full rounded-lg mb-4" />
        </div>
      ) : !currentProject ? (
        null
      ) : (
        <>
          <div className="flex items-center gap-3 p-4 bg-muted rounded-lg flex-wrap">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Filters:</span>

            <div className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
              <Label
                htmlFor="phase-filter"
                className="w-12 shrink-0 text-sm text-muted-foreground"
              >
                Phase:
              </Label>
              <Select
                value={selectedPhase || "_all"}
                onValueChange={(value) =>
                  setSelectedPhase(value === "_all" ? null : value)
                }
              >
                <SelectTrigger
                  id="phase-filter"
                  className="w-full sm:w-[180px]"
                  data-testid="select-filter-phase"
                >
                  <SelectValue placeholder="All Phases" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">All Phases</SelectItem>
                  {phaseList.map((phase) => (
                    <SelectItem key={phase.id} value={phase.id}>
                      {phase.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
              <Label
                htmlFor="room-filter"
                className="w-12 shrink-0 text-sm text-muted-foreground"
              >
                Room:
              </Label>
              <Select
                value={selectedRoom || "_all"}
                onValueChange={(value) =>
                  setSelectedRoom(value === "_all" ? null : value)
                }
              >
                <SelectTrigger
                  id="room-filter"
                  className="w-full sm:w-[180px]"
                  data-testid="select-filter-room"
                >
                  <SelectValue placeholder="All Rooms" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">All Rooms</SelectItem>
                  {floorplanRooms.map((room) => (
                    <SelectItem key={room.id} value={room.name}>
                      {room.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {categories.length > 0 && (
              <div className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
                <Label
                  htmlFor="category-filter"
                  className="w-12 shrink-0 text-sm text-muted-foreground"
                >
                  Type:
                </Label>
                <Select
                  value={selectedCategory || "_all"}
                  onValueChange={(value) =>
                    setSelectedCategory(value === "_all" ? null : value)
                  }
                >
                  <SelectTrigger
                    id="category-filter"
                    className="w-full sm:w-[180px]"
                    data-testid="select-filter-category"
                  >
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_all">All Categories</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {(selectedRoom || selectedPhase || selectedCategory) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                data-testid="button-clear-filters"
              >
                Clear All
              </Button>
            )}
          </div>

          {currentProject && loadingIdeas ? (
            <div className="photo-grid">
              <Skeleton className="h-64 w-full rounded-lg mb-4" />
              <Skeleton className="h-64 w-full rounded-lg mb-4" />
              <Skeleton className="h-64 w-full rounded-lg mb-4" />
            </div>
          ) : currentProject && filteredIdeas.length > 0 ? (
            <IdeaCardCollection>
              {(cardSize) => filteredIdeas.map((idea) => {
                const status =
                  idea.status === "completed"
                    ? "completed"
                    : idea.status === "approved"
                      ? "approved"
                      : idea.status === "rejected"
                        ? "rejected"
                        : idea.status === "in_progress" || idea.status === "in-progress"
                          ? "in-progress"
                          : "pending";
                const actualCost = toNumberOrZero((idea as any)?.actualCost);
                return (
                      <IdeaCard
                        size={cardSize}
                        showAdminControls
                        key={idea.id}
                        id={idea.id}
                        projectId={currentProject?.id}
                        phaseId={(idea as any).phaseId}
                        taskId={(idea as any).taskId || null}
                        title={idea.title}
                        description={idea.description || ""}
                        imageUrls={idea.imageUrls || null}
                        status={status}
                        scoreAverage={idea.scoreAverage}
                        scoreCount={idea.scoreCount}
                        myScore={idea.myScore}
                        categoryIds={idea.categoryIds}
                        featuredItems={featuredItems.filter((item) => item.ideaId === idea.id)}
                        actualCost={actualCost > 0 ? actualCost : undefined}
                        startDate={
                          (idea as any).startDate
                            ? new Date((idea as any).startDate).toISOString()
                            : null
                        }
                        endDate={
                          (idea as any).endDate
                            ? new Date((idea as any).endDate).toISOString()
                            : null
                        }
                        rooms={ensureArray<string>(idea.rooms)}
                        isPublic={idea.isPublic}
                        isArchived={(idea as any).isArchived}
                        verified={(idea as any).verified || false}
                        onRoomClick={handleRoomClick}
                      />

                );
              })}
            </IdeaCardCollection>
          ) : currentProject && (selectedRoom || selectedPhase || selectedCategory) ? (
            <div className="text-center p-8">
              <p className="text-muted-foreground">
                No ideas match the selected filters.
              </p>
              <Button variant="outline" className="mt-4" onClick={clearFilters}>
                Clear Filters
              </Button>
            </div>
          ) : currentProject ? (
            <div className="py-12 text-center space-y-4 text-muted-foreground">
              <h2 className="text-xl font-semibold text-foreground">
                No ideas yet
              </h2>
              <p>Share your first inspiration to kick off this project.</p>
              <div className="flex justify-center">
                <AddIdeaDialog projectId={currentProject.id} />
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
