import { RequireProject } from "@/components/RequireProject";
import { Switch, Route, Redirect, useLocation, useSearch } from "wouter";
import { queryClient } from "./lib/queryClient";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { NotFoundScreen, UnavailableScreen } from "@/components/ErrorScreen";
import { OfflineBanner } from "@/hooks/useOnlineStatus";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { AddressProvider } from "@/contexts/AddressContext";
import { ProjectProvider, useProject } from "@/contexts/ProjectContext";
import HomePage from "@/pages/HomePage";
import LandingPage from "@/pages/LandingPage";
import LoginPage from "@/pages/LoginPage";
import ProjectsPage from "@/pages/ProjectsPage";
import PublicPreviewPage from "@/pages/PublicPreviewPage";
import TasksPage from "@/pages/TasksPage";
import VendorsPage from "@/pages/VendorsPage";
import ProfilePage from "@/pages/ProfilePage";
import UserManagementPage from "@/pages/UserManagementPage";
import EmailTemplatesPage from "@/pages/EmailTemplatesPage";
import IdeasPage from "@/pages/IdeasPage";
import DecisionsPage from "@/pages/DecisionsPage";
import DecisionPage from "@/pages/DecisionPage";
import PurchasesPage from "@/pages/PurchasesPage";
import FloorplanPage from "@/pages/FloorplanPage";
import BudgetPage from "@/pages/BudgetPage";
import NotFound from "@/pages/not-found";
import AcceptInvitationPage from "@/pages/AcceptInvitationPage";
import { WorkspaceShell } from '@/components/WorkspaceShell';
import { GlobalLoader } from "@/components/GlobalLoader";
import { Settings, History, Upload, ClipboardList, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VersionHistory } from "@/components/VersionHistory";
import { PublishDialog } from "@/components/PublishDialog";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ProjectsManagementPanel } from "@/components/ProjectsManagementPanel";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { useQuery } from "@tanstack/react-query";
import type { ProjectVisibilitySettings } from "@contracts/models";
import { useAddress } from "@/contexts/AddressContext";
import { useEffect, useRef, useState } from "react";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import { ThemeInitializer } from "@/components/ThemeToggle";

function ShowcaseRoute({ projectId }: { projectId: string }) {
  const [location] = useLocation();
  const query = location.includes("?") ? location.slice(location.indexOf("?") + 1) : "";
  const isPreview = new URLSearchParams(query).get("preview") === "1";
  const page = <LandingPage projectId={projectId} />;

  if (!isPreview) {
    return page;
  }

  return (
    <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true, showPrivateContent: true }}>
      {page}
    </PreviewModeContext.Provider>
  );
}

function RouteScrollReset() {
  const [location] = useLocation();
  const pathname = location.split(/[?#]/, 1)[0];

  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);

  return null;
}

function PublicDefaultRoute() {
  const { data: projects, isLoading } = useQuery<Array<{ id: string }>>({
    queryKey: ["/api/public-projects"],
  });

  if (isLoading) return <div className="min-h-screen bg-background" />;
  const project = projects?.[0];
  return project ? <ShowcaseRoute projectId={project.id} /> : <HomePage />;
}

function UnauthenticatedRedirect({ path }: { path: string }) {
  const [, setLocation] = useLocation();
  const reported = useRef(false);
  useEffect(() => {
    if (!reported.current) {
      reported.current = true;
      // Development only: in production the console shouldn't list protected routes.
      if (import.meta.env.DEV) console.warn(`[RenoVote] Unauthenticated access to protected route: ${path}`);
    }
    const redirect = encodeURIComponent(path || "/dashboard");
    setLocation(`/login?redirect=${redirect}`);
  }, [path, setLocation]);
  return null;
}


function PreviewHeaderControls() {
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectsManagementOpen, setProjectsManagementOpen] = useState(false);
  const { currentAddressId } = useAddress();
  const { currentProject } = useProject();
  const [, setLocation] = useLocation();
  
  const { data: visibilitySettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", currentProject?.id, "visibility-settings"],
    enabled: !!currentProject,
  });
  const { data: changesSummary, isLoading: changesLoading } = useQuery<{ totalChanges: number }>({
    queryKey: ["/api/projects", currentProject?.id, "changes-summary"],
    enabled: !!currentProject,
  });

  if (!currentProject) return null;

  return (
    <div className="flex items-center gap-2">
      <Button variant="default" onClick={() => setLocation("/public-preview?edit=1")} data-testid="button-edit-showcase-header">
        <Pencil className="h-4 w-4" data-icon="inline-start" />
        Edit showcase
      </Button>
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
        <SheetContent className="w-[min(24rem,100vw)] overflow-auto">
          <SheetHeader>
            <SheetTitle>Manage Projects</SheetTitle>
            <SheetDescription>Manage which renovation projects are visible on your public showcase.</SheetDescription>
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
        <SheetContent className="w-[min(24rem,100vw)] overflow-auto">
          <SheetHeader>
            <SheetTitle>Public Showcase Settings</SheetTitle>
            <SheetDescription>Personalize your showcase and control visibility, publishing, and footer settings.</SheetDescription>
          </SheetHeader>
          <div className="mt-6">
            <SettingsPanel projectId={currentProject.id} visibilitySettings={visibilitySettings} />
          </div>
        </SheetContent>
      </Sheet>
      
      <Button 
        variant="default"
        onClick={() => setPublishDialogOpen(true)}
        disabled={changesLoading || (changesSummary?.totalChanges ?? 0) === 0}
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

// Pages anyone can open, signed in or not. Everything below PROTECTED_PATHS needs
// an account (logged-out visitors are sent to sign in). A path in neither list is
// a genuine 404, and logged-out visitors, who are most visitors, see it too
// instead of being redirected to a login page for a URL that doesn't exist.
const PUBLIC_PATHS = new Set(["/", "/login", "/accept-invitation", "/public"]);
const PROTECTED_PATHS = new Set([
  "/dashboard", "/overview", "/public-preview", "/floorplan", "/projects", "/phases", "/tasks",
  "/ideas", "/decisions", "/purchases", "/vendors", "/budget", "/user-management", "/email-templates", "/profile",
]);

// wouter's useLocation() is the path only; the query string comes from useSearch().
function classifyPath(location: string, search: string): "public" | "protected" | "unknown" {
  const path = location.length > 1 ? location.replace(/\/+$/, "") : location;
  if (path.startsWith("/showcase/") && path.length > "/showcase/".length) {
    // ?preview shows the private editing view of a showcase, which needs an account.
    return new URLSearchParams(search).has("preview") ? "protected" : "public";
  }
  if (PUBLIC_PATHS.has(path)) return "public";
  if (PROTECTED_PATHS.has(path)) return "protected";
  if (path.startsWith("/decisions/") && path.length > "/decisions/".length) return "protected";
  return "unknown";
}

function Router() {
  const { isAuthenticated, isLoading, serviceUnavailable, retryConnection } = useAuth();
  const [location] = useLocation();
  const search = useSearch();
  const pathWithoutQuery = location.split("?")[0];

  if (serviceUnavailable) {
    return <UnavailableScreen onRetry={retryConnection} />;
  }

  if (isLoading || !isAuthenticated) {
    const kind = classifyPath(location, search);
    if (kind !== "public") {
      // Not a public page: wait for the session check to finish before deciding,
      // rather than flashing the home page for a moment.
      if (isLoading) return <div className="min-h-screen bg-background" />;
      if (kind === "protected") return <UnauthenticatedRedirect path={location} />;
      return <NotFoundScreen fullPage />;
    }
    return (
      <Switch>
        <Route path="/login">{() => <LoginPage />}</Route>
        <Route path="/accept-invitation" component={AcceptInvitationPage} />
        <Route path="/" component={HomePage} />
        <Route path="/showcase/:projectId">
          {(params) => <ShowcaseRoute projectId={params.projectId} />}
        </Route>
        <Route path="/public" component={PublicDefaultRoute} />
      </Switch>
    );
  }

  if (pathWithoutQuery === "/accept-invitation") {
    return <AcceptInvitationPage />;
  }

  // The root URL is the public project directory for everyone, including signed-in users.
  if (pathWithoutQuery === "/") {
    return <HomePage />;
  }

  if (pathWithoutQuery.startsWith("/showcase/")) {
    return <ShowcaseRoute projectId={decodeURIComponent(pathWithoutQuery.slice("/showcase/".length))} />;
  }

  const isPreviewPage = pathWithoutQuery === '/public-preview';
  return (
    <AddressProvider>
      <ProjectProvider>
        <WorkspaceShell actions={isPreviewPage ? <PreviewHeaderControls /> : undefined}>
          {/* A crash on one page keeps the navigation working, and clears on navigating. */}
          <ErrorBoundary fullPage={false} resetKey={location}>
          <Switch>

            <Route path="/dashboard"><Redirect to="/public-preview" /></Route>
            <Route path="/overview"><Redirect to="/public-preview" /></Route>
            <Route path="/public-preview"><RequireProject><PublicPreviewPage /></RequireProject></Route>
            <Route path="/floorplan"><RequireProject><FloorplanPage /></RequireProject></Route>
            <Route path="/projects"><RequireProject><ProjectsPage /></RequireProject></Route>
            <Route path="/phases"><Redirect to="/projects" /></Route>
            <Route path="/tasks"><RequireProject><TasksPage /></RequireProject></Route>
            <Route path="/ideas"><RequireProject><IdeasPage /></RequireProject></Route>
            <Route path="/decisions"><RequireProject><DecisionsPage /></RequireProject></Route>
            <Route path="/decisions/:id">{(params) => <RequireProject><DecisionPage id={params.id} /></RequireProject>}</Route>
            <Route path="/purchases"><RequireProject><PurchasesPage /></RequireProject></Route>
            <Route path="/vendors"><RequireProject><VendorsPage /></RequireProject></Route>
            <Route path="/budget"><RequireProject><BudgetPage /></RequireProject></Route>
            <Route path="/user-management"><RequireProject><UserManagementPage /></RequireProject></Route>
            <Route path="/email-templates" component={EmailTemplatesPage} />
            <Route path="/profile" component={ProfilePage} />
            <Route path="/public" component={PublicDefaultRoute} />
            <Route component={NotFound} />
          </Switch>
          </ErrorBoundary>
        </WorkspaceShell>
      </ProjectProvider>
    </AddressProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouteScrollReset />
        <ThemeInitializer />
        <GlobalLoader />
        <Toaster />
        <OfflineBanner />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
