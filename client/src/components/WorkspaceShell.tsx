import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  Images,
  Lightbulb,
  Eye,
  Menu,
  LayoutDashboard,
  Layers,
  CheckSquare,
  Users,
  Map,
  DollarSign,
  Folder,
  UserCircle,
  LogOut,
  ChevronDown,
  House,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AddressSwitcher } from "@/components/AddressSwitcher";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { useProject } from "@/contexts/ProjectContext";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const primary = [
  { path: "/dashboard", label: "Journal", icon: Images },
  { path: "/ideas", label: "Ideas", icon: Lightbulb },
  { path: "/public-preview", label: "Showcase", icon: Eye },
];
const tools = [
  { path: "/overview", label: "Overview", icon: LayoutDashboard },
  { path: "/projects", label: "Projects", icon: Folder },
  { path: "/phases", label: "Phases", icon: Layers },
  { path: "/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/floorplan", label: "Floorplan", icon: Map },
  { path: "/budget", label: "Budget", icon: DollarSign },
  { path: "/vendors", label: "Vendors", icon: Users },
  { path: "/user-management", label: "Members", icon: Users },
  { path: "/profile", label: "Profile", icon: UserCircle },
];

export function WorkspaceShell({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  const [location] = useLocation();
  const path = location.split("?")[0];
  const [menuOpen, setMenuOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const { currentProject } = useProject();
  const { logout } = useAuth();
  useEffect(() => {
    setMenuOpen(false);
    setWorkspaceOpen(false);
    document.documentElement.scrollTop = 0;
  }, [location]);
  const active = (target: string) =>
    path === target || (target === "/dashboard" && path === "/");
  const links = (items: typeof primary) =>
    items.map((item) => (
      <Link
        key={item.path}
        href={item.path}
        className={cn("workspace-link", active(item.path) && "is-active")}
        aria-current={active(item.path) ? "page" : undefined}
        onClick={() => setMenuOpen(false)}
      >
        <item.icon aria-hidden="true" />
        <span>{item.label}</span>
      </Link>
    ));
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#workspace-content">
        Skip to content
      </a>
      <aside className="workspace-rail" aria-label="Desktop navigation">
        <Link href="/dashboard" className="workspace-brand">
          <House aria-hidden="true" /> RenoVote<span>RENOVATION JOURNAL</span>
        </Link>
        <nav aria-label="Main navigation">
          {links(primary)}
          <p className="nav-caption">YOUR WORKSPACE</p>
          {links(tools)}
        </nav>
        <Button variant="ghost" onClick={logout}>
          <LogOut data-icon="inline-start" /> Sign out
        </Button>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <Sheet open={workspaceOpen} onOpenChange={setWorkspaceOpen}>
            <SheetTrigger asChild>
              <button
                className="workspace-picker"
                aria-label="Switch workspace"
              >
                <span>YOUR RENOVATION</span>
                <strong>{currentProject?.name ?? "Choose a project"}</strong>
                <ChevronDown aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="workspace-sheet">
              <SheetHeader>
                <SheetTitle>Your workspace</SheetTitle>
                <SheetDescription>
                  Choose an address and project to work on.
                </SheetDescription>
              </SheetHeader>
              <div className="workspace-selectors">
                <label>
                  Address
                  <AddressSwitcher />
                </label>
                <label>
                  Project
                  <ProjectSwitcher />
                </label>
              </div>
              <Button onClick={() => setWorkspaceOpen(false)}>Done</Button>
            </SheetContent>
          </Sheet>
          <ThemeToggle />
        </header>
        {actions && <div className="workspace-actions">{actions}</div>}
        <main
          id="workspace-content"
          className="workspace-content"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
      <nav className="workspace-bottom" aria-label="Mobile navigation">
        {links(primary)}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <button
              className={cn(
                "workspace-link",
                tools.some((item) => active(item.path)) && "is-active",
              )}
              data-testid="button-sidebar-toggle"
            >
              <Menu aria-hidden="true" />
              <span>More</span>
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="workspace-sheet">
            <SheetHeader>
              <SheetTitle>Your renovation toolkit</SheetTitle>
              <SheetDescription>
                Plans, people, and the details that make it happen.
              </SheetDescription>
            </SheetHeader>
            <nav className="workspace-tools" aria-label="Project tools">
              {links(tools)}
            </nav>
            <Button variant="outline" onClick={logout}>
              <LogOut data-icon="inline-start" /> Sign out
            </Button>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
