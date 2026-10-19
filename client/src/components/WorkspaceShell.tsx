import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  Images,
  Lightbulb,
  Eye,
  Menu,
  LayoutDashboard,
  CheckSquare,
  Users,
  Map,
  DollarSign,
  Vote,
  ShoppingCart,
  Folder,
  UserCircle,
  Mail,
  CreditCard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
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
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { RenoVoteBrand } from "@/components/RenoVoteBrand";
import { ReconciliationBanner } from "@/components/ReconciliationBanner";
import { DemoBanner } from "@/components/DemoBanner";
import { HelpEmbed } from "@/components/HelpEmbed";

interface NavItem {
  path: string;
  label: string;
  icon: typeof Mail;
  /** Renders as a plain external link instead of a client-side route. */
  external?: boolean;
}

// The email template editor is gated at runtime (self-host only, never
// commercial — see useAuth's `features` and server/config/runtime.ts), so
// it's always listed here and filtered out in the component body based on
// that flag rather than a build-time constant. Billing (commercial only,
// external link to openstarterkit.dev) isn't in these arrays at all, since
// its destination URL is only known at runtime — it's appended last in the
// component body instead.
const EMAILS_PATH = "/email-templates";

const primary: NavItem[] = [
  { path: "/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/ideas", label: "Ideas", icon: Lightbulb },
  { path: "/decisions", label: "Decisions", icon: Vote },
  { path: "/public-preview", label: "Showcase", icon: Eye },
];
const tools: NavItem[] = [
  { path: "/projects", label: "Projects & Phases", icon: Folder },
  { path: "/purchases", label: "Purchases", icon: ShoppingCart },
  { path: "/floorplan", label: "Floorplan", icon: Map },
  { path: "/budget", label: "Budget", icon: DollarSign },
  { path: "/vendors", label: "Vendors", icon: Users },
  { path: "/user-management", label: "Members", icon: Users },
  { path: EMAILS_PATH, label: "Emails", icon: Mail },
  { path: "/profile", label: "Profile", icon: UserCircle },
];
// The desktop rail reads top to bottom, so it uses its own explicit order
// rather than the mobile primary/tools split (bottom-tab vs "More" sheet).
const desktopNav: NavItem[] = [
  { path: "/public-preview", label: "Showcase", icon: Eye },
  { path: "/projects", label: "Projects & Phases", icon: Folder },
  { path: "/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/ideas", label: "Ideas", icon: Lightbulb },
  { path: "/decisions", label: "Decisions", icon: Vote },
  { path: "/purchases", label: "Purchases", icon: ShoppingCart },
  { path: "/budget", label: "Budget", icon: DollarSign },
  { path: "/vendors", label: "Vendors", icon: Users },
  { path: "/floorplan", label: "Floorplan", icon: Map },
  { path: "/user-management", label: "Members", icon: Users },
  { path: EMAILS_PATH, label: "Emails", icon: Mail },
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
  const [railCollapsed, setRailCollapsed] = useState(() => globalThis.localStorage?.getItem("renovote:rail-collapsed") === "true");
  const { logout, features } = useAuth();
  // Billing links out to openstarterkit.dev to manage the plan, so it's
  // commercial-only and always last — appended here rather than kept in the
  // static arrays, since its URL is only known once `features` loads.
  const billingItem: NavItem | null = features.billing
    ? { path: features.billingUrl, label: "Billing", icon: CreditCard, external: true }
    : null;
  const withEmailsAndBilling = (items: NavItem[]) => {
    const filtered = features.emailTemplates ? items : items.filter((item) => item.path !== EMAILS_PATH);
    return billingItem ? [...filtered, billingItem] : filtered;
  };
  const toolsItems = withEmailsAndBilling(tools);
  const desktopNavItems = withEmailsAndBilling(desktopNav);
  useEffect(() => {
    setMenuOpen(false);
  }, [location]);
  const active = (target: string) =>
    path === target ||
    (target === "/dashboard" && path === "/") ||
    // A decision's own page keeps "Decisions" highlighted.
    (target === "/decisions" && path.startsWith("/decisions/"));
  const links = (items: NavItem[]) =>
    items.map((item) =>
      item.external ? (
        <a
          key={item.path}
          href={item.path}
          className="workspace-link"
          aria-label={item.label}
          onClick={() => setMenuOpen(false)}
        >
          <item.icon aria-hidden="true" />
          <span>{item.label}</span>
        </a>
      ) : (
        <Link
          key={item.path}
          href={item.path}
          className={cn("workspace-link", active(item.path) && "is-active")}
          aria-current={active(item.path) ? "page" : undefined}
          aria-label={item.label}
          onClick={() => setMenuOpen(false)}
        >
          <item.icon aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
      ),
    );
  return (
    <div className={cn("workspace-shell", railCollapsed && "workspace-rail-collapsed")}>
      <a className="skip-link" href="#workspace-content">
        Skip to content
      </a>
      <aside className="workspace-rail" aria-label="Desktop navigation">
        <div className="workspace-rail-header">
        <RenoVoteBrand className="workspace-brand" />
          <Button variant="ghost" size="icon" className="workspace-rail-toggle" aria-label={railCollapsed ? "Expand navigation" : "Collapse navigation"} onClick={() => { const next = !railCollapsed; setRailCollapsed(next); globalThis.localStorage?.setItem("renovote:rail-collapsed", String(next)); }}>
            {railCollapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          </Button>
        </div>
        <nav aria-label="Main navigation">
          {links(desktopNavItems)}
        </nav>
        {!features.demo && (
          <Button variant="default" className="workspace-signout" onClick={logout}>
            <LogOut data-icon="inline-start" /> Sign out
          </Button>
        )}
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <div className="workspace-header-selectors" role="group" aria-label="Workspace selection">
            <AddressSwitcher />
            <ProjectSwitcher />
          </div>
          <div className="workspace-header-actions">
            {actions}
            <Button variant="ghost" size="icon" asChild>
              <Link href="/" className="relative" data-testid="button-preview-public-site" aria-label="Preview public site" title="Preview public site">
                <svg className="pointer-events-none absolute !h-8 !w-8" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <rect x="2" y="3" width="28" height="26" rx="3" />
                  <path d="M2 10h28" />
                  <circle cx="6" cy="6.5" r="0.65" fill="currentColor" stroke="none" />
                  <circle cx="9" cy="6.5" r="0.65" fill="currentColor" stroke="none" />
                  <circle cx="12" cy="6.5" r="0.65" fill="currentColor" stroke="none" />
                </svg>
                <Eye className="relative translate-y-1" aria-hidden="true" />
              </Link>
            </Button>
            <ThemeToggle />
          </div>
        </header>
        <main
          id="workspace-content"
          className="workspace-content"
          tabIndex={-1}
        >
          {features.demo && <DemoBanner />}
          {features.billing && <ReconciliationBanner />}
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
                toolsItems.some((item) => active(item.path)) && "is-active",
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
              {links(toolsItems)}
            </nav>
            {!features.demo && (
              <Button variant="default" onClick={logout}>
                <LogOut data-icon="inline-start" /> Sign out
              </Button>
            )}
          </SheetContent>
        </Sheet>
      </nav>
      <HelpEmbed />
    </div>
  );
}
