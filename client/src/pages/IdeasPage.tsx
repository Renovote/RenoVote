import { IdeaCard } from "@/components/IdeaCard";
import { AddIdeaDialog } from "@/components/AddIdeaDialog";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { useLocation } from "wouter";
import type { Project, Phase, Idea, FloorplanRoom } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Filter } from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function IdeasPage() {
  const [location] = useLocation();
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [selectedPhase, setSelectedPhase] = useState<string | null>(null);
  const { user } = useAuth();
  const { currentAddressId } = useAddress();

  const projectsQueryKey = currentAddressId 
    ? [`/api/projects?addressId=${currentAddressId}`] 
    : ["/api/projects"];

  const { data: projects } = useQuery<Project[]>({
    queryKey: projectsQueryKey,
    enabled: !!user,
  });

  const currentProject = projects?.[0];

  const { data: phases } = useQuery<Phase[]>({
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

  useEffect(() => {
    const searchParams = new URLSearchParams(location.split('?')[1]);
    const roomParam = searchParams.get('room');
    if (roomParam) {
      // Decode the room name in case it was URL encoded
      const decodedRoom = decodeURIComponent(roomParam);
      console.log('Setting room from URL:', decodedRoom);
      setSelectedRoom(decodedRoom);
    } else {
      // Clear filter if no room param
      setSelectedRoom(null);
    }
  }, [location]);

  useEffect(() => {
    console.log('Selected room:', selectedRoom);
    console.log('Available rooms:', floorplanRooms?.map(r => r.name));
  }, [selectedRoom, floorplanRooms]);

  const filteredIdeas = ideas?.filter((idea) => {
    if (selectedRoom && !(idea as any).rooms?.includes(selectedRoom)) return false;
    if (selectedPhase && (idea as any).phaseId !== selectedPhase) return false;
    return true;
  });

  const handleRoomClick = (room: string) => {
    setSelectedRoom(room === selectedRoom ? null : room);
  };

  const clearFilters = () => {
    setSelectedRoom(null);
    setSelectedPhase(null);
  };

  return (
    <div className="p-6 bg-background space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Renovation Ideas</h1>
          <p className="text-muted-foreground">Browse and vote on design concepts</p>
        </div>
        {currentProject && <AddIdeaDialog projectId={currentProject.id} />}
      </div>

      {!currentProject ? (
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p className="mb-4">Create your first renovation project to get started!</p>
          <CreateProjectDialog 
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
        </div>
      ) : (
        <>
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
              <SelectValue>
                {selectedRoom || "All Rooms"}
              </SelectValue>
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
                phaseId={(idea as any).phaseId}
                taskId={(idea as any).taskId || null}
                title={idea.title}
                description={idea.description || ""}
                imageUrls={idea.imageUrls || null}
                status={status}
                votes={idea.votes}
                actualCost={Number((idea as any).actualCost || 0)}
                startDate={(idea as any).startDate ? new Date((idea as any).startDate).toISOString() : null}
                endDate={(idea as any).endDate ? new Date((idea as any).endDate).toISOString() : null}
                rooms={(idea as any).rooms || []}
                isPublic={idea.isPublic}
                verified={(idea as any).verified || false}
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
        </>
      )}
    </div>
  );
}
