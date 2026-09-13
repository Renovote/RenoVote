import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { AddressProvider } from "@/contexts/AddressContext";
import { ProjectProvider, useProject } from "@/contexts/ProjectContext";
import HomePage from "@/pages/HomePage";
import LandingPage from "@/pages/LandingPage";
import LoginPage from "@/pages/LoginPage";
import ProjectDashboard from "@/pages/ProjectDashboard";
import ProjectsPage from "@/pages/ProjectsPage";
import PublicPreviewPage from "@/pages/PublicPreviewPage";
import PhasesPage from "@/pages/PhasesPage";
import TasksPage from "@/pages/TasksPage";
import VendorsPage from "@/pages/VendorsPage";
import ProfilePage from "@/pages/ProfilePage";
import UserManagementPage from "@/pages/UserManagementPage";
import IdeasPage from "@/pages/IdeasPage";
import FloorplanPage from "@/pages/FloorplanPage";
import BudgetPage from "@/pages/BudgetPage";
import NotFound from "@/pages/not-found";
import AcceptInvitationPage from "@/pages/AcceptInvitationPage";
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
  SidebarHeader 
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AddressSwitcher } from "@/components/AddressSwitcher";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { GlobalLoader } from "@/components/GlobalLoader";
import { LayoutDashboard, Layers, CheckSquare, Users, LogOut, UserCircle, Settings, Map, Lightbulb, DollarSign, Folder, Eye, History, Upload, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VersionHistory } from "@/components/VersionHistory";
import { PublishDialog } from "@/components/PublishDialog";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ProjectsManagementPanel } from "@/components/ProjectsManagementPanel";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useQuery } from "@tanstack/react-query";
import type { ProjectVisibilitySettings } from "@contracts/models";
import { useAddress } from "@/contexts/AddressContext";
import { useState } from "react";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";

function ShowcaseRoute({ projectId }: { projectId: string }) {
  const [location] = useLocation();
  const query = location.includes("?") ? location.slice(location.indexOf("?") + 1) : "";
  const isPreview = new URLSearchParams(query).get("preview") === "1";
  const page = <LandingPage projectId={projectId} />;

  if (!isPreview) {
    return page;
  }

  return (
    <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true }}>
      {page}
    </PreviewModeContext.Provider>
  );
}

const menuItems = [
  { title: "Overview", icon: LayoutDashboard, path: "/dashboard" },
  { title: "Public Preview", icon: Eye, path: "/public-preview" },
  { title: "Floorplan", icon: Map, path: "/floorplan" },
  { title: "Projects", icon: Folder, path: "/projects" },
  { title: "Phases", icon: Layers, path: "/phases" },
  { title: "Tasks", icon: CheckSquare, path: "/tasks" },
  { title: "Ideas", icon: Lightbulb, path: "/ideas" },
  { title: "Vendors", icon: Users, path: "/vendors" },
  { title: "Budget", icon: DollarSign, path: "/budget" },
  { title: "User Management", icon: Settings, path: "/user-management" },
];

function AppSidebar() {
  const [location, navigate] = useLocation();
  const { logout } = useAuth();

  return (
    <Sidebar>
      <SidebarHeader className="border-b p-4">
        <h2 className="text-lg font-semibold" data-testid="text-app-title">Renovation Manager</h2>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {menuItems.map((item) => {
                const pathWithoutQuery = location.split('?')[0];
                const isActive = pathWithoutQuery === item.path || (item.path === "/dashboard" && pathWithoutQuery === "/");
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      onClick={() => navigate(item.path)}
                      isActive={isActive}
                      data-testid={`button-nav-${item.title.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => navigate("/profile")}
                  isActive={location === "/profile"}
                  data-testid="button-nav-profile"
                >
                  <UserCircle className="h-4 w-4" />
                  <span>Profile</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <Button
              variant="ghost"
              className="w-full justify-start"
              onClick={logout}
              data-testid="button-logout"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Logout
            </Button>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

function PreviewHeaderControls() {
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectsManagementOpen, setProjectsManagementOpen] = useState(false);
  const { currentAddressId } = useAddress();
  const { currentProject } = useProject();
  
  const { data: visibilitySettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", currentProject?.id, "visibility-settings"],
    enabled: !!currentProject,
  });

  if (!currentProject) return null;

  return (
    <div className="flex items-center gap-2">
      <Sheet open={projectsManagementOpen} onOpenChange={setProjectsManagementOpen}>
        <Tooltip>
          <SheetTrigger asChild>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" data-testid="button-projects-management">
                <ClipboardList className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
          </SheetTrigger>
          <TooltipContent>
            <p>Manage Projects & Public Visibility</p>
          </TooltipContent>
        </Tooltip>
        <SheetContent className="w-96 overflow-auto">
          <SheetHeader>
            <SheetTitle>Manage Projects</SheetTitle>
          </SheetHeader>
          <div className="mt-6">
            {currentAddressId && <ProjectsManagementPanel addressId={currentAddressId} />}
          </div>
        </SheetContent>
      </Sheet>

      <VersionHistory 
        projectId={currentProject.id}
        trigger={
          <Button variant="ghost" size="icon" data-testid="button-history">
            <History className="h-4 w-4" />
          </Button>
        }
      />

      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" data-testid="button-settings-header">
            <Settings className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent className="w-96 overflow-auto">
          <SheetHeader>
            <SheetTitle>Public Showcase Settings</SheetTitle>
          </SheetHeader>
          <div className="mt-6">
            <SettingsPanel projectId={currentProject.id} visibilitySettings={visibilitySettings} />
          </div>
        </SheetContent>
      </Sheet>
      
      <Button 
        variant="default"
        onClick={() => setPublishDialogOpen(true)}
        data-testid="button-publish-header"
      >
        <Upload className="h-4 w-4 mr-2" />
        Publish
      </Button>

      <PublishDialog
        projectId={currentProject.id}
        open={publishDialogOpen}
        onOpenChange={setPublishDialogOpen}
      />
    </div>
  );
}

function Router() {
  const { isAuthenticated, isLoading } = useAuth();
  const [location] = useLocation();
  const pathWithoutQuery = location.split("?")[0];

  if (isLoading || !isAuthenticated) {
    return (
      <Switch>
        <Route path="/login" component={LoginPage} />
        <Route path="/accept-invitation" component={AcceptInvitationPage} />
        <Route path="/" component={HomePage} />
        <Route path="/showcase/:projectId">
          {(params) => <ShowcaseRoute projectId={params.projectId} />}
        </Route>
        <Route path="/public">{() => <LandingPage />}</Route>
        <Route component={HomePage} />
      </Switch>
    );
  }

  if (pathWithoutQuery === "/accept-invitation") {
    return <AcceptInvitationPage />;
  }

  if (pathWithoutQuery.startsWith("/showcase/")) {
    return <ShowcaseRoute projectId={decodeURIComponent(pathWithoutQuery.slice("/showcase/".length))} />;
  }

  const sidebarStyle = {
    "--sidebar-width": "16rem",
  };

  // Pages that don't need address context
  const addressIndependentPages = ['/profile', '/accept-invitation'];
  const showAddressSwitcher = !addressIndependentPages.includes(pathWithoutQuery);
  const isPreviewPage = pathWithoutQuery === '/public-preview';

  return (
    <AddressProvider>
      <ProjectProvider>
        <SidebarProvider style={sidebarStyle as React.CSSProperties}>
          <div className="flex h-screen w-full">
            <AppSidebar />
          <div className="flex flex-col flex-1">
            <header className="flex items-center justify-between p-2 border-b gap-4">
              <SidebarTrigger data-testid="button-sidebar-toggle" />
              <div className="flex-1 flex justify-center">
                {showAddressSwitcher && (
                  <div className="flex items-center gap-3 flex-nowrap max-w-full overflow-hidden">
                    <div className="shrink-0">
                      <AddressSwitcher />
                    </div>
                    <div className="shrink-0">
                      <ProjectSwitcher />
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isPreviewPage && <PreviewHeaderControls />}
                <ThemeToggle />
              </div>
            </header>
            <main className="flex-1 overflow-auto">
              <Switch>
                <Route path="/" component={ProjectDashboard} />
                <Route path="/dashboard" component={ProjectDashboard} />
                <Route path="/public-preview" component={PublicPreviewPage} />
                <Route path="/floorplan" component={FloorplanPage} />
                <Route path="/projects" component={ProjectsPage} />
                <Route path="/phases" component={PhasesPage} />
                <Route path="/tasks" component={TasksPage} />
                <Route path="/ideas" component={IdeasPage} />
                <Route path="/vendors" component={VendorsPage} />
                <Route path="/budget" component={BudgetPage} />
                <Route path="/user-management" component={UserManagementPage} />
                <Route path="/profile" component={ProfilePage} />
                <Route path="/public">{() => <LandingPage />}</Route>
                <Route component={NotFound} />
              </Switch>
            </main>
          </div>
        </div>
        </SidebarProvider>
      </ProjectProvider>
    </AddressProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <GlobalLoader />
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
