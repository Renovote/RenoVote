import { PublicHeader } from "@/components/PublicHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { IdeaCard } from "@/components/IdeaCard";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Phase, Idea, FloorplanRoom } from "@shared/schema";
import heroImage from "@assets/generated_images/Hero_renovation_showcase_image_df482ec3.png";

type IdeaSection = "before" | "current" | "planned";

export default function LandingPage() {
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [timelineValue, setTimelineValue] = useState([100]);
  const [activeSection, setActiveSection] = useState<IdeaSection>("current");

  const { data: phases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", "default", "phases"],
    retry: false,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", "default", "ideas"],
    retry: false,
  });

  const { data: floorplanRooms } = useQuery<FloorplanRoom[]>({
    queryKey: ["/api/projects", "default", "floorplan-rooms"],
    retry: false,
  });

  const toggleRoom = (roomName: string) => {
    setSelectedRooms(prev =>
      prev.includes(roomName) 
        ? prev.filter(r => r !== roomName)
        : [...prev, roomName]
    );
  };

  // Sort timeline phases by progress
  const sortedPhases = useMemo(() => {
    if (!phases) return [];
    return [...phases].sort((a, b) => {
      if (a.status === "completed" && b.status !== "completed") return -1;
      if (a.status !== "completed" && b.status === "completed") return 1;
      return a.progress - b.progress;
    });
  }, [phases]);

  // Get current phase marker position based on slider value
  const currentPhaseIndex = Math.floor((timelineValue[0] / 100) * Math.max(0, sortedPhases.length - 1));

  // Filter ideas by selected rooms and timeline phase
  const filteredIdeas = useMemo(() => {
    if (!ideas) return [];
    let filtered = ideas;
    
    // Filter by selected rooms
    if (selectedRooms.length > 0) {
      filtered = filtered.filter(idea => 
        idea.rooms && idea.rooms.some(room => selectedRooms.includes(room))
      );
    }
    
    // Filter by selected phase from timeline (if not at 100%)
    if (timelineValue[0] < 100 && sortedPhases.length > 0) {
      const selectedPhase = sortedPhases[currentPhaseIndex];
      
      if (selectedPhase) {
        filtered = filtered.filter(idea => idea.phaseId === selectedPhase.id);
      }
    }
    
    return filtered;
  }, [ideas, selectedRooms, timelineValue, sortedPhases, currentPhaseIndex]);

  // Organize ideas by status
  const beforeIdeas = filteredIdeas.filter(idea => idea.status === "completed");
  const currentIdeas = filteredIdeas.filter(idea => idea.status === "in-progress");
  const plannedIdeas = filteredIdeas.filter(idea => idea.status === "pending");

  return (
    <div className="min-h-screen bg-background">
      <PublicHeader />
      
      {/* Hero Section */}
      <section className="relative h-[60vh] flex items-center justify-center overflow-hidden mt-16">
        <div 
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${heroImage})` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/60" />
        
        <div className="relative z-10 max-w-5xl mx-auto px-6 text-center text-white">
          <h1 className="text-5xl md:text-6xl font-bold mb-4 leading-tight">
            Ice House Renovation
          </h1>
          <p className="text-xl md:text-2xl text-white/90 max-w-3xl mx-auto">
            Follow our journey transforming a historic ice house into a modern home
          </p>
        </div>
      </section>

      {/* Interactive Floorplan */}
      {floorplanRooms && floorplanRooms.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 py-12">
          <div className="mb-8">
            <h2 className="text-3xl font-bold mb-2">Explore by Room</h2>
            <p className="text-muted-foreground">Click on rooms to filter ideas by location</p>
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-6">
              <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
                <div className="absolute inset-0 bg-gradient-to-br from-muted/40 to-muted/20 border-2 border-muted-foreground/20 rounded-lg flex items-center justify-center">
                  {floorplanRooms.length === 0 && (
                    <div className="text-muted-foreground text-sm">
                      Floorplan rooms will appear here
                    </div>
                  )}
                  {floorplanRooms.map((room) => {
                    const isSelected = selectedRooms.includes(room.name);
                    const x = parseFloat(room.x);
                    const y = parseFloat(room.y);
                    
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
      )}

      {/* Project Timeline Slider */}
      {sortedPhases && sortedPhases.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 py-12">
          <div className="mb-8">
            <h2 className="text-3xl font-bold mb-2">Project Timeline</h2>
            <p className="text-muted-foreground">Explore the renovation phases over time</p>
          </div>

          <Card>
            <CardContent className="p-8">
              <div className="space-y-6">
                <Slider
                  value={timelineValue}
                  onValueChange={setTimelineValue}
                  max={100}
                  step={1}
                  className="w-full"
                  data-testid="slider-timeline"
                />
                
                <div className="flex justify-between items-start">
                  {sortedPhases.map((phase, index) => (
                    <div
                      key={phase.id}
                      className={`flex flex-col items-center text-center transition-opacity ${
                        index === currentPhaseIndex ? 'opacity-100' : 'opacity-40'
                      }`}
                      style={{ width: `${100 / sortedPhases.length}%` }}
                    >
                      <div className={`w-3 h-3 rounded-full mb-2 ${
                        index === currentPhaseIndex ? 'bg-primary' : 'bg-muted-foreground'
                      }`} />
                      <p className="text-xs font-medium mb-1">{phase.name}</p>
                      <Badge
                        variant={phase.status === "completed" ? "default" : "secondary"}
                        className={
                          phase.status === "completed" 
                            ? "bg-chart-3 text-white" 
                            : phase.status === "in-progress"
                            ? "bg-primary text-primary-foreground"
                            : ""
                        }
                      >
                        {phase.status === "completed" ? "Done" : phase.status === "in-progress" ? "Active" : "Planned"}
                      </Badge>
                      <p className="text-xs text-muted-foreground mt-1">{phase.progress}%</p>
                    </div>
                  ))}
                </div>

                {sortedPhases[currentPhaseIndex] && (
                  <Card className="bg-muted/30">
                    <CardHeader>
                      <CardTitle className="text-lg">{sortedPhases[currentPhaseIndex].name}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {sortedPhases[currentPhaseIndex].description && (
                        <p className="text-sm text-muted-foreground mb-3">
                          {sortedPhases[currentPhaseIndex].description}
                        </p>
                      )}
                      <div className="flex gap-6 text-sm">
                        <div>
                          <span className="text-muted-foreground">Budget:</span>{" "}
                          <span className="font-semibold">
                            ${Number(sortedPhases[currentPhaseIndex].estimatedCost).toLocaleString()}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Progress:</span>{" "}
                          <span className="font-semibold">{sortedPhases[currentPhaseIndex].progress}%</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {/* Before, Current, Planned Ideas */}
      <section className="max-w-7xl mx-auto px-6 pb-16">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-bold mb-2">Renovation Ideas</h2>
            <p className="text-muted-foreground">Browse ideas by project status</p>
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
                  {beforeIdeas.map((idea) => (
                    <IdeaCard
                      key={idea.id}
                      id={idea.id}
                      title={idea.title}
                      description={idea.description || ""}
                      imageUrl={idea.imageUrl || ""}
                      status="completed"
                      votes={idea.votes}
                      estimatedCost={idea.estimatedCost ? Number(idea.estimatedCost) : undefined}
                      rooms={idea.rooms || []}
                      onRoomClick={(room) => toggleRoom(room)}
                    />
                  ))}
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
                  {currentIdeas.map((idea) => (
                    <IdeaCard
                      key={idea.id}
                      id={idea.id}
                      title={idea.title}
                      description={idea.description || ""}
                      imageUrl={idea.imageUrl || ""}
                      status="in-progress"
                      votes={idea.votes}
                      estimatedCost={idea.estimatedCost ? Number(idea.estimatedCost) : undefined}
                      rooms={idea.rooms || []}
                      onRoomClick={(room) => toggleRoom(room)}
                    />
                  ))}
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
                  {plannedIdeas.map((idea) => (
                    <IdeaCard
                      key={idea.id}
                      id={idea.id}
                      title={idea.title}
                      description={idea.description || ""}
                      imageUrl={idea.imageUrl || ""}
                      status="pending"
                      votes={idea.votes}
                      estimatedCost={idea.estimatedCost ? Number(idea.estimatedCost) : undefined}
                      rooms={idea.rooms || []}
                      onRoomClick={(room) => toggleRoom(room)}
                    />
                  ))}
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
    </div>
  );
}
