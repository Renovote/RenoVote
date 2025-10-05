import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import HomePage from "@/pages/HomePage";
import LandingPage from "@/pages/LandingPage";
import ProjectDashboard from "@/pages/ProjectDashboard";
import PhasesPage from "@/pages/PhasesPage";
import TasksPage from "@/pages/TasksPage";
import VendorsPage from "@/pages/VendorsPage";
import ProfilePage from "@/pages/ProfilePage";
import UserManagementPage from "@/pages/UserManagementPage";
import NotFound from "@/pages/not-found";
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
import { LayoutDashboard, Layers, CheckSquare, Users, LogOut, UserCircle, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";

const menuItems = [
  { title: "Overview", icon: LayoutDashboard, path: "/dashboard" },
  { title: "Phases", icon: Layers, path: "/phases" },
  { title: "Tasks", icon: CheckSquare, path: "/tasks" },
  { title: "Vendors", icon: Users, path: "/vendors" },
  { title: "User Management", icon: Settings, path: "/user-management" },
  { title: "Profile", icon: UserCircle, path: "/profile" },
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
              {menuItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    onClick={() => navigate(item.path)}
                    isActive={location === item.path}
                    data-testid={`button-nav-${item.title.toLowerCase()}`}
                  >
                    <item.icon className="h-4 w-4" />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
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

function Router() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading || !isAuthenticated) {
    return (
      <Switch>
        <Route path="/" component={HomePage} />
        <Route path="/showcase/:projectId">
          {(params) => <LandingPage projectId={params.projectId} />}
        </Route>
        <Route path="/public">{() => <LandingPage />}</Route>
        <Route component={HomePage} />
      </Switch>
    );
  }

  const sidebarStyle = {
    "--sidebar-width": "16rem",
  };

  return (
    <SidebarProvider style={sidebarStyle as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1">
          <header className="flex items-center justify-between p-2 border-b gap-4">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
            <div className="flex-1 flex justify-center">
              <AddressSwitcher />
            </div>
            <ThemeToggle />
          </header>
          <main className="flex-1 overflow-auto">
            <Switch>
              <Route path="/" component={ProjectDashboard} />
              <Route path="/dashboard" component={ProjectDashboard} />
              <Route path="/phases" component={PhasesPage} />
              <Route path="/tasks" component={TasksPage} />
              <Route path="/vendors" component={VendorsPage} />
              <Route path="/user-management" component={UserManagementPage} />
              <Route path="/profile" component={ProfilePage} />
              <Route path="/public">{() => <LandingPage />}</Route>
              <Route component={NotFound} />
            </Switch>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
