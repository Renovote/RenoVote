import type { TodoItem } from "@/components/TodoList";

export type PageChecklistEntry = {
  intent: string;
  todos: TodoItem[];
  title: string;
  className?: string;
};

export const PAGE_CHECKLISTS: Record<string, PageChecklistEntry> = {
  AcceptInvitationPage: {
    intent:
      "Allow invited collaborators to convert their email invite into a RenoVote account that is scoped to the shared project.",
    title: "Accept invitation TODOs",
    todos: [
      {
        id: "accept-invite-expiry-guard",
        label:
          "Prevent signup when the invitation's expiresAt timestamp has passed and show a dedicated expired state instead of the form.",
        completed: false,
      },
      {
        id: "accept-invite-expiry-banner",
        label:
          "Display the invitation's expiration date or countdown so invitees know how long their link remains valid.",
        completed: false,
      },
      {
        id: "accept-invite-password-confirm",
        label:
          "Add a confirm-password or strength indicator to reduce typos when collaborators create their credentials.",
        completed: false,
      },
    ],
  },
  BudgetPage: {
    intent: "Provide a rollup of estimated versus actual renovation costs across phases and detailed cost items.",
    title: "Budget page TODOs",
    className: "px-6",
    todos: [
      {
        id: "budget-include-task-costs",
        label:
          "Incorporate task-level cost records when calculating actual totals so we are not limited to idea actualCost fields.",
        completed: false,
      },
      {
        id: "budget-show-all-phases",
        label:
          "Replace the hard-coded slice to four phases with a scrollable list or pagination so later phases are not hidden.",
        completed: false,
      },
      {
        id: "budget-error-state",
        label:
          "Surface an error or retry UI when fetching phase or cost data fails instead of silently rendering an empty section.",
        completed: false,
      },
    ],
  },
  FloorplanPage: {
    intent:
      "Let project teams view and maintain an address's annotated floorplan so ideas and tasks can be mapped to specific rooms.",
    title: "Floorplan page TODOs",
    className: "px-6",
    todos: [
      {
        id: "floorplan-empty-guidance",
        label:
          "Show a first-run message or CTA to upload a floorplan when a project exists but no asset has been configured yet.",
        completed: false,
      },
      {
        id: "floorplan-loading-state",
        label:
          "Provide a loading indicator while floorplan assets and rooms resolve instead of showing a blank canvas.",
        completed: false,
      },
      {
        id: "floorplan-error-state",
        label:
          "Handle failures from useFloorplanData/useFloorplanAssets with an inline error so users can retry uploads.",
        completed: false,
      },
    ],
  },
  HomePage: {
    intent:
      "Market the platform and highlight publicly shared renovation projects to encourage visitors to log in or explore showcases.",
    title: "Home page TODOs",
    className: "max-w-6xl mx-auto px-6 py-6",
    todos: [
      {
        id: "home-error-state",
        label:
          "Display a friendly error message when loading /api/public-projects fails instead of leaving the grid empty.",
        completed: false,
      },
      {
        id: "home-pagination",
        label:
          "Add pagination or a load-more control so long lists of public projects do not render as an unbounded grid.",
        completed: false,
      },
      {
        id: "home-search",
        label:
          "Provide search or filtering (e.g., by room type or budget) so visitors can find relevant public projects more quickly.",
        completed: false,
      },
    ],
  },
  IdeasPage: {
    intent: "Curate renovation ideas, vote on concepts, and connect inspirations to rooms, phases, and downstream tasks.",
    title: "Ideas page TODOs",
    className: "px-6",
    todos: [
      {
        id: "ideas-header-cta",
        label:
          "Always expose the AddIdeaDialog in the header so users can add their first idea without scrolling to the empty state.",
        completed: false,
      },
      {
        id: "ideas-filter-sync",
        label:
          "Sync selected room/phase filters back to the query string so the view can be shared and restored on reload.",
        completed: false,
      },
      {
        id: "ideas-error-state",
        label:
          "Show error messaging when phase or idea queries fail instead of falling back to an empty masonry column.",
        completed: false,
      },
    ],
  },
  LandingPage: {
    intent:
      "Present a public-friendly showcase of a project's phases, ideas, timeline, and budget controls for prospective viewers.",
    title: "Public landing TODOs",
    className: "max-w-7xl mx-auto px-6 py-6",
    todos: [
      {
        id: "landing-project-selector",
        label:
          "Allow visitors to pick which public project to preview instead of assuming the caller passes a projectId prop.",
        completed: false,
      },
      {
        id: "landing-loading-states",
        label:
          "Add skeletons or spinners for the timeline, ideas, and budget sections while their queries resolve.",
        completed: false,
      },
      {
        id: "landing-error-state",
        label:
          "Surface per-section error messaging when showcase queries fail so editors can diagnose visibility settings issues.",
        completed: false,
      },
    ],
  },
  LoginPage: {
    intent: "Authenticate invited collaborators so they can access their tenant's renovation workspace.",
    title: "Login page TODOs",
    todos: [
      {
        id: "login-forgot-password",
        label:
          "Add a forgot-password recovery link so users can reset credentials without contacting an administrator.",
        completed: false,
      },
      {
        id: "login-remember-me-toggle",
        label:
          "Expose a remember-me checkbox rather than hard-coding rememberMe: true in the request payload.",
        completed: false,
      },
      {
        id: "login-error-detail",
        label:
          "Map server error codes to human-friendly messages (e.g., account locked) instead of showing a generic catch-all alert.",
        completed: false,
      },
    ],
  },
  PhasesPage: {
    intent: "List project phases so teams can monitor progress, costs, and public visibility for each milestone.",
    title: "Phases page TODOs",
    className: "px-6",
    todos: [
      {
        id: "phases-status-alignment",
        label:
          "Normalize Phase.status values to the PhaseCard status enum instead of casting with as any so badges render consistently.",
        completed: false,
      },
      {
        id: "phases-ordering",
        label:
          "Enable drag-and-drop or manual ordering of phases so the roadmap reflects the intended sequence.",
        completed: false,
      },
      {
        id: "phases-error-state",
        label:
          "Add error handling for the phases query to inform the user when fetching phase data fails.",
        completed: false,
      },
    ],
  },
  ProfilePage: {
    intent: "Let each collaborator manage personal details and the addresses tied to their RenoVote account.",
    title: "Profile page TODOs",
    className: "px-6",
    todos: [
      {
        id: "profile-avatar-upload",
        label:
          "Provide controls to upload or change the profile avatar instead of only displaying profileImageUrl if set.",
        completed: false,
      },
      {
        id: "profile-password-management",
        label:
          "Add change-password and security settings so users can rotate credentials without contacting support.",
        completed: false,
      },
      {
        id: "profile-notification-preferences",
        label:
          "Expose notification preferences (email, digest cadence) alongside basic name fields.",
        completed: false,
      },
    ],
  },
  ProjectDashboard: {
    intent: "Summarize key metrics for the active project, including progress, ideas, and cost breakdowns.",
    title: "Dashboard TODOs",
    className: "px-6",
    todos: [
      {
        id: "dashboard-phase-navigation",
        label:
          "Wire PhaseCard onClick handlers to navigate to the selected phase instead of leaving them as empty callbacks.",
        completed: false,
      },
      {
        id: "dashboard-error-state",
        label:
          "Add dedicated error UI for phase and idea queries so the overview doesn't silently fail when data cannot load.",
        completed: false,
      },
      {
        id: "dashboard-empty-widgets",
        label:
          "Show meaningful placeholders in the stats cards when no project is selected rather than leaving stale values.",
        completed: false,
      },
    ],
  },
  ProjectsPage: {
    intent: "Manage renovation projects for the selected address, including creation, visibility, and default selection.",
    title: "Projects page TODOs",
    className: "px-6",
    todos: [
      {
        id: "projects-switch-form",
        label:
          "Bind the public/default switches to form state instead of relying on FormData so their values persist on submit.",
        completed: false,
      },
      {
        id: "projects-error-state",
        label:
          "Surface API errors when project queries fail so admins understand why the list is empty.",
        completed: false,
      },
      {
        id: "projects-search",
        label:
          "Add search or filtering when an address has many projects to make navigation easier.",
        completed: false,
      },
    ],
  },
  PublicPreviewPage: {
    intent:
      "Preview how a project's public showcase appears, including gating visibility controls before publishing.",
    title: "Public preview TODOs",
    className: "px-6",
    todos: [
      {
        id: "public-preview-selector",
        label:
          "Let admins choose which public project to preview instead of always showing the first available project.",
        completed: false,
      },
      {
        id: "public-preview-loading",
        label:
          "Add explicit loading states while phases and ideas load so the overlay doesn't momentarily render empty.",
        completed: false,
      },
      {
        id: "public-preview-error",
        label:
          "Show inline errors when showcase data fails to load to help diagnose visibility settings issues.",
        completed: false,
      },
    ],
  },
  TasksPage: {
    intent: "Track renovation tasks, connect them to phases, and record costs, ideas, and vendor assignments.",
    title: "Tasks page TODOs",
    className: "px-6",
    todos: [
      {
        id: "tasks-filtering",
        label:
          "Introduce status/phase filters or a board view so large task lists remain manageable.",
        completed: false,
      },
      {
        id: "tasks-phase-prereq",
        label:
          "Guide users to create phases before adding tasks since taskPhaseId is required but no helper appears when list is empty.",
        completed: false,
      },
      {
        id: "tasks-error-state",
        label:
          "Surface errors from the task, phase, and vendor queries rather than failing silently.",
        completed: false,
      },
    ],
  },
  UserManagementPage: {
    intent:
      "Manage project membership and invitations, including role changes and invitation lifecycle controls.",
    title: "User management TODOs",
    className: "px-6",
    todos: [
      {
        id: "user-management-project-switcher",
        label:
          "Add a project selector so admins can switch contexts without relying on the first project auto-select.",
        completed: false,
      },
      {
        id: "user-management-search",
        label:
          "Provide member filtering or search when projects have long rosters.",
        completed: false,
      },
      {
        id: "user-management-error",
        label:
          "Expose error messaging for member and invitation queries to highlight permission or network failures.",
        completed: false,
      },
    ],
  },
  VendorsPage: {
    intent: "Catalog vendors attached to the project so tasks and costs can reference reliable partners.",
    title: "Vendors page TODOs",
    className: "px-6",
    todos: [
      {
        id: "vendors-search",
        label:
          "Add search and sorting for vendor cards so the list scales beyond a handful of entries.",
        completed: false,
      },
      {
        id: "vendors-documents",
        label:
          "Support attaching documents (contracts, insurance) to vendor records for easy reference.",
        completed: false,
      },
      {
        id: "vendors-error-state",
        label:
          "Surface an error state when vendor queries fail so admins know why the directory is empty.",
        completed: false,
      },
    ],
  },
  NotFound: {
    intent: "Inform users when they navigate to an unknown route and guide them back to the application.",
    title: "Not found TODOs",
    todos: [
      {
        id: "not-found-navigation",
        label:
          "Add a button that returns users to the dashboard or home page instead of leaving them at a dead end.",
        completed: false,
      },
      {
        id: "not-found-search",
        label:
          "Consider offering quick links to common areas (projects, tasks) so recovery from a broken link is easier.",
        completed: false,
      },
      {
        id: "not-found-reporting",
        label:
          "Include a way to report the broken link so the team can wire the missing route.",
        completed: false,
      },
    ],
  },
};
