import { PublicHeader } from "@/components/PublicHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProgressBar } from "@/components/ProgressBar";
import { Clock, CheckCircle2, Calendar } from "lucide-react";
import { useState } from "react";
import heroImage from "@assets/generated_images/Hero_renovation_showcase_image_df482ec3.png";
import kitchenImage from '@assets/generated_images/Kitchen_renovation_idea_0f07d8bf.png';
import bathroomImage from '@assets/generated_images/Bathroom_renovation_idea_79a7ffd6.png';
import livingRoomImage from '@assets/generated_images/Living_room_renovation_idea_fd1c5eb6.png';

export default function LandingPage() {
  const [selectedPhase, setSelectedPhase] = useState("all");

  const phases = [
    { id: "demo", name: "Demo & Demolition", status: "completed", progress: 100 },
    { id: "electrical", name: "Electrical & Plumbing", status: "current", progress: 65 },
    { id: "framing", name: "Framing & Drywall", status: "planned", progress: 0 },
    { id: "finishing", name: "Finishing", status: "planned", progress: 0 },
  ];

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
      <section className="max-w-7xl mx-auto px-6 py-12">
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">Project Timeline</h2>
          <p className="text-muted-foreground">Track our renovation progress through each phase</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {phases.map((phase) => (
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
                  {phase.status === "completed" && (
                    <CheckCircle2 className="h-5 w-5 text-chart-3 flex-shrink-0" />
                  )}
                  {phase.status === "current" && (
                    <Clock className="h-5 w-5 text-primary flex-shrink-0" />
                  )}
                  {phase.status === "planned" && (
                    <Calendar className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <Badge 
                    variant={phase.status === "completed" ? "default" : "secondary"}
                    className={
                      phase.status === "completed" 
                        ? "bg-chart-3 text-white" 
                        : phase.status === "current"
                        ? "bg-primary text-primary-foreground"
                        : ""
                    }
                  >
                    {phase.status === "completed" ? "Completed" : phase.status === "current" ? "In Progress" : "Planned"}
                  </Badge>
                  <ProgressBar value={phase.progress} />
                  <p className="text-sm text-muted-foreground">{phase.progress}% complete</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <Card className="overflow-hidden">
                <img src={heroImage} alt="Before renovation" className="w-full h-48 object-cover" />
                <CardContent className="pt-4">
                  <h4 className="font-semibold mb-2">Main Structure</h4>
                  <p className="text-sm text-muted-foreground">Original industrial space with concrete floors and exposed beams</p>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <img src={kitchenImage} alt="Kitchen before" className="w-full h-48 object-cover" />
                <CardContent className="pt-4">
                  <h4 className="font-semibold mb-2">Kitchen Area</h4>
                  <p className="text-sm text-muted-foreground">Minimal fixtures, outdated plumbing</p>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <img src={bathroomImage} alt="Bathroom before" className="w-full h-48 object-cover" />
                <CardContent className="pt-4">
                  <h4 className="font-semibold mb-2">Bathroom Space</h4>
                  <p className="text-sm text-muted-foreground">Original industrial bathroom layout</p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
          
          <TabsContent value="current" className="space-y-6">
            <div>
              <h3 className="text-2xl font-bold mb-4">Current Progress</h3>
              <p className="text-muted-foreground mb-6">
                See what we're working on right now
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Electrical & Plumbing - 65% Complete</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <img src={livingRoomImage} alt="Current work" className="w-full h-64 object-cover rounded-lg" />
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Recent Updates:</span>
                    </div>
                    <ul className="space-y-1 text-sm">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-chart-3" />
                        Main electrical panel upgraded
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-chart-3" />
                        Kitchen plumbing roughed in
                      </li>
                      <li className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-primary" />
                        Bathroom fixtures being installed
                      </li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
              
              <Card>
                <CardHeader>
                  <CardTitle>Recent Milestones</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex gap-4 pb-4 border-b">
                      <div className="h-2 w-2 rounded-full bg-chart-3 mt-2" />
                      <div className="flex-1">
                        <p className="font-medium">Demo & Demolition Complete</p>
                        <p className="text-sm text-muted-foreground">All prep work finished under budget</p>
                        <p className="text-xs text-muted-foreground mt-1">2 weeks ago</p>
                      </div>
                    </div>
                    <div className="flex gap-4 pb-4 border-b">
                      <div className="h-2 w-2 rounded-full bg-primary mt-2" />
                      <div className="flex-1">
                        <p className="font-medium">Electrical Panel Upgraded</p>
                        <p className="text-sm text-muted-foreground">200A service installed</p>
                        <p className="text-xs text-muted-foreground mt-1">1 week ago</p>
                      </div>
                    </div>
                    <div className="flex gap-4">
                      <div className="h-2 w-2 rounded-full bg-primary mt-2" />
                      <div className="flex-1">
                        <p className="font-medium">Plumbing Rough-In Started</p>
                        <p className="text-sm text-muted-foreground">Kitchen and bathrooms in progress</p>
                        <p className="text-xs text-muted-foreground mt-1">3 days ago</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
          
          <TabsContent value="planned" className="space-y-6">
            <div>
              <h3 className="text-2xl font-bold mb-4">What's Coming Next</h3>
              <p className="text-muted-foreground mb-6">
                Upcoming phases and design concepts
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <Card className="overflow-hidden">
                <img src={kitchenImage} alt="Planned kitchen" className="w-full h-48 object-cover" />
                <CardContent className="pt-4">
                  <Badge className="mb-2">Phase 3</Badge>
                  <h4 className="font-semibold mb-2">Modern Kitchen</h4>
                  <p className="text-sm text-muted-foreground">Marble countertops, custom cabinets, brass fixtures</p>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <img src={bathroomImage} alt="Planned bathroom" className="w-full h-48 object-cover" />
                <CardContent className="pt-4">
                  <Badge className="mb-2">Phase 4</Badge>
                  <h4 className="font-semibold mb-2">Spa Bathroom</h4>
                  <p className="text-sm text-muted-foreground">Luxury finishes with freestanding tub</p>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <img src={livingRoomImage} alt="Planned living room" className="w-full h-48 object-cover" />
                <CardContent className="pt-4">
                  <Badge className="mb-2">Phase 4</Badge>
                  <h4 className="font-semibold mb-2">Living Spaces</h4>
                  <p className="text-sm text-muted-foreground">Custom built-ins and modern finishes</p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
