import { PublicHeader } from "@/components/PublicHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProgressBar } from "@/components/ProgressBar";
import { Clock, CheckCircle2, Calendar } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Phase, Idea } from "@shared/schema";
import heroImage from "@assets/generated_images/Hero_renovation_showcase_image_df482ec3.png";

export default function LandingPage() {
  const [selectedPhase, setSelectedPhase] = useState("all");

  const { data: phases } = useQuery<Phase[]>({
    queryKey: ["/api/projects", "default", "phases"],
    retry: false,
  });

  const { data: ideas } = useQuery<(Idea & { votes: number })[]>({
    queryKey: ["/api/projects", "default", "ideas"],
    retry: false,
  });

  const completedPhases = phases?.filter(p => p.status === "completed") || [];
  const currentPhase = phases?.find(p => p.status === "in-progress" || (p.status !== "completed" && p.progress > 0));
  const plannedPhases = phases?.filter(p => p.status === "pending" && p.progress === 0) || [];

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

      {/* Phase Timeline */}
      {phases && phases.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 py-12">
          <div className="mb-8">
            <h2 className="text-3xl font-bold mb-2">Project Timeline</h2>
            <p className="text-muted-foreground">Track our renovation progress through each phase</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {phases.map((phase) => {
              const status = phase.status === "completed" ? "completed" 
                : phase.progress > 0 ? "current" 
                : "planned";
              
              return (
                <Card 
                  key={phase.id}
                  className={`cursor-pointer transition-all hover-elevate ${
                    selectedPhase === phase.id ? 'ring-2 ring-primary' : ''
                  }`}
                  onClick={() => setSelectedPhase(phase.id)}
                  data-testid={`card-phase-${phase.id}`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base leading-tight">{phase.name}</CardTitle>
                      {status === "completed" && (
                        <CheckCircle2 className="h-5 w-5 text-chart-3 flex-shrink-0" />
                      )}
                      {status === "current" && (
                        <Clock className="h-5 w-5 text-primary flex-shrink-0" />
                      )}
                      {status === "planned" && (
                        <Calendar className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <Badge 
                        variant={status === "completed" ? "default" : "secondary"}
                        className={
                          status === "completed" 
                            ? "bg-chart-3 text-white" 
                            : status === "current"
                            ? "bg-primary text-primary-foreground"
                            : ""
                        }
                      >
                        {status === "completed" ? "Completed" : status === "current" ? "In Progress" : "Planned"}
                      </Badge>
                      <ProgressBar value={phase.progress} />
                      <p className="text-sm text-muted-foreground">{phase.progress}% complete</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Before, Current, Planned Tabs */}
      <section className="max-w-7xl mx-auto px-6 pb-16">
        <Tabs defaultValue="current" className="w-full">
          <TabsList className="grid w-full max-w-md mx-auto grid-cols-3 mb-8">
            <TabsTrigger value="before" data-testid="tab-before">Before</TabsTrigger>
            <TabsTrigger value="current" data-testid="tab-current">Current</TabsTrigger>
            <TabsTrigger value="planned" data-testid="tab-planned">Planned</TabsTrigger>
          </TabsList>
          
          <TabsContent value="before" className="space-y-6">
            <div>
              <h3 className="text-2xl font-bold mb-4">Before Renovation</h3>
              <p className="text-muted-foreground mb-6">
                The original state of the ice house before any work began
              </p>
            </div>
            {completedPhases.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {completedPhases.map((phase) => (
                  <Card key={phase.id} className="overflow-hidden">
                    <CardContent className="pt-6">
                      <h4 className="font-semibold mb-2">{phase.name}</h4>
                      <p className="text-sm text-muted-foreground">{phase.description || "Phase completed"}</p>
                      <p className="text-sm text-muted-foreground mt-2">Budget: ${Number(phase.estimatedCost).toLocaleString()}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
          
          <TabsContent value="current" className="space-y-6">
            <div>
              <h3 className="text-2xl font-bold mb-4">Current Progress</h3>
              <p className="text-muted-foreground mb-6">
                See what we're working on right now
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {currentPhase && (
                <Card>
                  <CardHeader>
                    <CardTitle>{currentPhase.name} - {currentPhase.progress}% Complete</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {currentPhase.description && (
                      <p className="text-muted-foreground">{currentPhase.description}</p>
                    )}
                    <ProgressBar value={currentPhase.progress} />
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Budget:</span>
                        <span className="font-semibold">${Number(currentPhase.estimatedCost).toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Spent:</span>
                        <span className="font-semibold">${Number(currentPhase.actualCost).toLocaleString()}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
              
              {ideas && ideas.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Popular Ideas</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {ideas
                        .sort((a, b) => b.votes - a.votes)
                        .slice(0, 3)
                        .map((idea) => (
                          <div key={idea.id} className="flex items-start gap-3 pb-3 border-b last:border-0">
                            {idea.imageUrl && (
                              <img src={idea.imageUrl} alt={idea.title} className="w-16 h-16 object-cover rounded" />
                            )}
                            <div className="flex-1">
                              <p className="font-medium">{idea.title}</p>
                              <p className="text-sm text-muted-foreground line-clamp-1">{idea.description}</p>
                              <p className="text-xs text-muted-foreground mt-1">{idea.votes} votes</p>
                            </div>
                          </div>
                        ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>
          
          <TabsContent value="planned" className="space-y-6">
            <div>
              <h3 className="text-2xl font-bold mb-4">What's Coming Next</h3>
              <p className="text-muted-foreground mb-6">
                Upcoming phases and design concepts
              </p>
            </div>
            {plannedPhases.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {plannedPhases.map((phase, index) => (
                  <Card key={phase.id} className="overflow-hidden">
                    <CardContent className="pt-6">
                      <Badge className="mb-2">Phase {index + completedPhases.length + 2}</Badge>
                      <h4 className="font-semibold mb-2">{phase.name}</h4>
                      <p className="text-sm text-muted-foreground">{phase.description || "Coming soon"}</p>
                      <p className="text-sm text-muted-foreground mt-2">Estimated: ${Number(phase.estimatedCost).toLocaleString()}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
