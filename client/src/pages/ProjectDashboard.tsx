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
import { Home, LayoutDashboard, Lightbulb, DollarSign, Map, Settings } from "lucide-react";
import { useState } from "react";
import kitchenImage from '@assets/generated_images/Kitchen_renovation_idea_0f07d8bf.png';
import bathroomImage from '@assets/generated_images/Bathroom_renovation_idea_79a7ffd6.png';
import livingRoomImage from '@assets/generated_images/Living_room_renovation_idea_fd1c5eb6.png';

const menuItems = [
  { title: "Overview", icon: LayoutDashboard, id: "overview" },
  { title: "Ideas", icon: Lightbulb, id: "ideas" },
  { title: "Floorplan", icon: Map, id: "floorplan" },
  { title: "Budget", icon: DollarSign, id: "budget" },
  { title: "Settings", icon: Settings, id: "settings" },
];

export default function ProjectDashboard() {
  const [activeView, setActiveView] = useState("overview");

  const style = {
    "--sidebar-width": "16rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <Sidebar>
          <SidebarHeader className="p-4 border-b">
            <div className="flex items-center gap-2">
              <Home className="h-5 w-5 text-primary" />
              <div>
                <h2 className="font-semibold">Ice House</h2>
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
                    <AddPhaseDialog />
                    <AddIdeaDialog />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatsCard title="Total Budget" value="$125K" icon={DollarSign} />
                  <StatsCard title="Completed" value="3/8" icon={Home} description="Phases" />
                  <StatsCard title="Active Ideas" value="24" icon={Lightbulb} />
                  <StatsCard title="Progress" value="38%" icon={LayoutDashboard} />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <h2 className="text-xl font-semibold">Active Phases</h2>
                    <PhaseCard
                      title="Demo & Demolition"
                      status="completed"
                      progress={100}
                      estimatedCost={15000}
                      actualCost={14500}
                    />
                    <PhaseCard
                      title="Electrical & Plumbing"
                      status="in-progress"
                      progress={65}
                      estimatedCost={28000}
                      actualCost={18500}
                    />
                  </div>

                  <CostBreakdown
                    items={[
                      { category: "Materials", estimated: 45000, actual: 42500 },
                      { category: "Labor", estimated: 35000, actual: 38000 },
                      { category: "Permits", estimated: 8000, actual: 7500 },
                    ]}
                  />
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
                  <AddIdeaDialog />
                </div>

                <div className="columns-1 md:columns-2 lg:columns-3 xl:columns-4 gap-4">
                  <IdeaCard
                    id="1"
                    title="Modern Kitchen Remodel"
                    description="Complete kitchen renovation with marble countertops and brass fixtures."
                    imageUrl={kitchenImage}
                    status="approved"
                    votes={24}
                    estimatedCost={35000}
                    rooms={["Kitchen"]}
                  />
                  <IdeaCard
                    id="2"
                    title="Luxury Spa Bathroom"
                    description="Transform into a spa-like retreat with freestanding tub."
                    imageUrl={bathroomImage}
                    status="in-progress"
                    votes={18}
                    estimatedCost={22000}
                    rooms={["Master Bath"]}
                  />
                  <IdeaCard
                    id="3"
                    title="Built-in Shelving"
                    description="Custom shelving and fireplace surround."
                    imageUrl={livingRoomImage}
                    status="pending"
                    votes={12}
                    estimatedCost={8500}
                    rooms={["Living Room"]}
                  />
                </div>
              </div>
            )}

            {activeView === "floorplan" && (
              <div className="space-y-6 max-w-screen-2xl mx-auto">
                <div>
                  <h1 className="text-3xl font-bold">Floorplan</h1>
                  <p className="text-muted-foreground">Interactive floor layout with room markers</p>
                </div>
                <FloorplanViewer />
              </div>
            )}

            {activeView === "budget" && (
              <div className="space-y-6 max-w-screen-2xl mx-auto">
                <div>
                  <h1 className="text-3xl font-bold">Budget Analysis</h1>
                  <p className="text-muted-foreground">Track costs across all phases</p>
                </div>
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <CostBreakdown
                    title="Phase 1: Demo"
                    items={[
                      { category: "Labor", estimated: 8000, actual: 7500 },
                      { category: "Equipment", estimated: 5000, actual: 5200 },
                      { category: "Disposal", estimated: 2000, actual: 1800 },
                    ]}
                  />
                  <CostBreakdown
                    title="Phase 2: Electrical"
                    items={[
                      { category: "Materials", estimated: 12000, actual: 8500 },
                      { category: "Labor", estimated: 16000, actual: 10000 },
                    ]}
                  />
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
