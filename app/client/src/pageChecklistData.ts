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
      "Guide invited collaborators through a polished conversion funnel that validates their invite, confirms the destination project, and reassures them with contextual messaging before they create their RenoVote account.",
    title: "Accept invitation TODOs",
    todos: [
      {
        id: "accept-invite-expiry-guard",
        label:
          "Prevent signup when the invitation's expiresAt timestamp has passed, swap the form for an animated expired-state card, and offer a CTA that triggers a resend invitation mutation.",
        completed: false,
      },
      {
        id: "accept-invite-expiry-banner",
        label:
          "Display the invitation's expiration date with a live countdown ticker and subtle pulse animation so invitees understand the remaining time at a glance.",
        completed: false,
      },
      {
        id: "accept-invite-password-confirm",
        label:
          "Add a confirm-password field paired with an inline strength meter that progressively reveals requirements and uses color feedback as the user types.",
        completed: false,
      },
      {
        id: "accept-invite-progress-tracker",
        label:
          "Introduce a two-step progress tracker that highlights invite verification first and account creation second so the flow feels guided and dynamic.",
        completed: false,
      },
      {
        id: "accept-invite-project-context",
        label:
          "Render an animated project summary card (logo, address, collaborator count) sourced from the invite payload to reassure users that they are joining the correct workspace.",
        completed: false,
      },
    ],
  },
  BudgetPage: {
    intent:
      "Provide an interactive financial cockpit that contrasts estimated versus actual renovation costs, highlights deltas across phases, and encourages teams to drill into detailed cost items for remediation.",
    title: "Budget page TODOs",
    className: "px-6",
    todos: [
      {
        id: "budget-include-task-costs",
        label:
          "Incorporate task-level cost records into the aggregation pipeline, update the UI totals with animated count-up transitions, and highlight discrepancies with colored badges.",
        completed: false,
      },
      {
        id: "budget-show-all-phases",
        label:
          "Replace the hard-coded slice to four phases with a horizontally scrollable carousel that previews each phase's spend trajectory using responsive sparkline charts.",
        completed: false,
      },
      {
        id: "budget-error-state",
        label:
          "Surface an error or retry UI that combines an alert banner with a retry button and gracefully fades cost widgets to a disabled state while fetching fails.",
        completed: false,
      },
      {
        id: "budget-dynamic-filters",
        label:
          "Introduce animated chip filters for vendor, phase, and cost category that instantly refetch and re-render the totals with skeleton placeholders.",
        completed: false,
      },
      {
        id: "budget-drilldown-drawer",
        label:
          "Add a slide-in drawer that opens when users click a cost row, showing a detailed ledger with charts and contextual notes sourced from related tasks or ideas.",
        completed: false,
      },
    ],
  },
  FloorplanPage: {
    intent:
      "Let project teams browse an address's annotated floorplan with smooth zooming, room overlays, and contextual metadata so ideas and tasks can be mapped to specific rooms with confidence.",
    title: "Floorplan page TODOs",
    className: "px-6",
    todos: [
      {
        id: "floorplan-empty-guidance",
        label:
          "Show a first-run message with a guided upload walkthrough, including progressive illustrations and an upload button that transitions to the asset manager when clicked.",
        completed: false,
      },
      {
        id: "floorplan-loading-state",
        label:
          "Provide a loading indicator that displays a skeleton blueprint and shimmer animation while floorplan assets and rooms resolve.",
        completed: false,
      },
      {
        id: "floorplan-error-state",
        label:
          "Handle failures from useFloorplanData/useFloorplanAssets with an inline error panel, a retry control, and contextual troubleshooting tips.",
        completed: false,
      },
      {
        id: "floorplan-interactive-legend",
        label:
          "Introduce an interactive legend that highlights rooms on hover, filters the canvas by room type, and animates matching annotations.",
        completed: false,
      },
      {
        id: "floorplan-room-details",
        label:
          "Add a room detail drawer that slides in when a user selects a room, showing linked ideas, tasks, and costs with quick navigation chips.",
        completed: false,
      },
    ],
  },
  HomePage: {
    intent:
      "Market the platform with interactive storytelling, highlight publicly shared renovation projects, and nudge visitors toward login or showcase exploration through dynamic, personalized content.",
    title: "Home page TODOs",
    className: "max-w-6xl mx-auto px-6 py-6",
    todos: [
      {
        id: "home-error-state",
        label:
          "Display a friendly error message when loading /api/public-projects fails, accompanied by a retry button and animated empty-state illustration.",
        completed: false,
      },
      {
        id: "home-pagination",
        label:
          "Add pagination or a load-more control with infinite-scroll sentinel animations so long lists of public projects feel effortless to browse.",
        completed: false,
      },
      {
        id: "home-search",
        label:
          "Provide search or filtering chips (e.g., by room type or budget) that dynamically refetch and animate project cards into view.",
        completed: false,
      },
      {
        id: "home-featured-carousel",
        label:
          "Introduce a featured projects carousel with autoplay, pause-on-hover, and parallax transitions to spotlight marquee renovations.",
        completed: false,
      },
      {
        id: "home-personalized-callouts",
        label:
          "Tailor hero messaging based on whether a visitor is authenticated, animating between signup CTAs and project dashboards in real time.",
        completed: false,
      },
    ],
  },
  IdeasPage: {
    intent:
      "Curate renovation ideas with collaborative voting, inspire contributors with rich media cards, and connect inspirations to rooms, phases, and downstream tasks through responsive interactions.",
    title: "Ideas page TODOs",
    className: "px-6",
    todos: [
      {
        id: "ideas-header-cta",
        label:
          "Always expose the AddIdeaDialog in the header, using a floating action button that animates into a full-screen modal on smaller breakpoints.",
        completed: false,
      },
      {
        id: "ideas-filter-sync",
        label:
          "Sync selected room/phase filters back to the query string, and animate masonry cards in/out as filter chips change.",
        completed: false,
      },
      {
        id: "ideas-error-state",
        label:
          "Show error messaging when phase or idea queries fail with inline toasts and contextual retry CTAs instead of falling back to an empty masonry column.",
        completed: false,
      },
      {
        id: "ideas-live-votes",
        label:
          "Highlight live vote count changes with optimistic updates and celebratory micro-animations when thresholds are reached.",
        completed: false,
      },
      {
        id: "ideas-card-expansion",
        label:
          "Enable expandable idea cards that reveal room assignments, media galleries, and task links in a smooth accordion transition.",
        completed: false,
      },
    ],
  },
  LandingPage: {
    intent:
      "Present a public-friendly showcase of a project's phases, ideas, timeline, and budget controls with immersive storytelling that converts casual visitors into engaged followers.",
    title: "Public landing TODOs",
    className: "max-w-7xl mx-auto px-6 py-6",
    todos: [
      {
        id: "landing-project-selector",
        label:
          "Allow visitors to pick which public project to preview using a hero-level selector that gracefully animates between showcase summaries.",
        completed: false,
      },
      {
        id: "landing-loading-states",
        label:
          "Add skeletons or spinners for the timeline, ideas, and budget sections while their queries resolve, staggering their reveal for a polished effect.",
        completed: false,
      },
      {
        id: "landing-error-state",
        label:
          "Surface per-section error messaging when showcase queries fail so editors can diagnose visibility settings issues, complete with inline retry actions.",
        completed: false,
      },
      {
        id: "landing-phase-animations",
        label:
          "Animate timeline phase cards on scroll with fade-and-slide transitions to reinforce the narrative arc of the renovation.",
        completed: false,
      },
      {
        id: "landing-budget-toggle",
        label:
          "Introduce a toggle that switches between estimate and actual views, animating the chart bars to show the delta.",
        completed: false,
      },
    ],
  },
  LoginPage: {
    intent:
      "Authenticate invited collaborators through a trustworthy, low-friction experience that adapts to device context and promotes account recovery without support tickets.",
    title: "Login page TODOs",
    todos: [
      {
        id: "login-forgot-password",
        label:
          "Add a forgot-password recovery link with modal confirmation and inline validation so users can reset credentials without contacting an administrator.",
        completed: false,
      },
      {
        id: "login-remember-me-toggle",
        label:
          "Expose a remember-me checkbox with explanatory tooltip rather than hard-coding rememberMe: true in the request payload.",
        completed: false,
      },
      {
        id: "login-error-detail",
        label:
          "Map server error codes to human-friendly messages (e.g., account locked) using toast notifications and inline field highlighting instead of showing a generic catch-all alert.",
        completed: false,
      },
      {
        id: "login-progressive-disclosure",
        label:
          "Hide advanced security options behind an accordion that expands when MFA is required, keeping the primary form minimal until needed.",
        completed: false,
      },
      {
        id: "login-session-status",
        label:
          "Display a dynamic session status banner indicating when the user last logged in and whether their session will persist, using subtle fade animations.",
        completed: false,
      },
    ],
  },
  PhasesPage: {
    intent:
      "List project phases in an interactive roadmap so teams can monitor progress, costs, and public visibility for each milestone while understanding downstream dependencies.",
    title: "Phases page TODOs",
    className: "px-6",
    todos: [
      {
        id: "phases-status-alignment",
        label:
          "Normalize Phase.status values to the PhaseCard status enum, ensuring badges render consistently and animate between states with color transitions.",
        completed: false,
      },
      {
        id: "phases-ordering",
        label:
          "Enable drag-and-drop or manual ordering of phases with optimistic reordering animations so the roadmap reflects the intended sequence.",
        completed: false,
      },
      {
        id: "phases-error-state",
        label:
          "Add error handling for the phases query to inform the user when fetching phase data fails, including inline retry buttons.",
        completed: false,
      },
      {
        id: "phases-progress-bar",
        label:
          "Display an aggregate progress bar at the top that updates in real time as phases change status, with tooltips explaining percentage logic.",
        completed: false,
      },
      {
        id: "phases-detail-panel",
        label:
          "Open a phase detail side panel when a card is clicked, showing upcoming tasks, budget summary, and visibility toggles with tabs.",
        completed: false,
      },
    ],
  },
  ProfilePage: {
    intent:
      "Let each collaborator manage personal details, addresses, and communication preferences in a rich account hub that surfaces security insights and personalization options.",
    title: "Profile page TODOs",
    className: "px-6",
    todos: [
      {
        id: "profile-avatar-upload",
        label:
          "Provide controls to upload or change the profile avatar with cropping, preview animations, and graceful fallback to initials.",
        completed: false,
      },
      {
        id: "profile-password-management",
        label:
          "Add change-password and security settings with inline strength indicators, MFA prompts, and success toasts so users can rotate credentials without contacting support.",
        completed: false,
      },
      {
        id: "profile-notification-preferences",
        label:
          "Expose notification preferences (email, digest cadence) alongside basic name fields, using toggles that instantly reflect state changes.",
        completed: false,
      },
      {
        id: "profile-address-manager",
        label:
          "Introduce an address manager that allows adding/removing properties with slide-in forms and contextual tooltips for invitation counts.",
        completed: false,
      },
      {
        id: "profile-activity-feed",
        label:
          "Show a personalized activity feed summarizing recent project interactions with filters for notifications, votes, and comments.",
        completed: false,
      },
    ],
  },
  ProjectDashboard: {
    intent:
      "Summarize key metrics for the active project in a living command center that spotlights progress, ideas, costs, and risks through real-time visualizations.",
    title: "Dashboard TODOs",
    className: "px-6",
    todos: [
      {
        id: "dashboard-phase-navigation",
        label:
          "Wire PhaseCard onClick handlers to navigate to the selected phase, animating a route transition that keeps context about the active project.",
        completed: false,
      },
      {
        id: "dashboard-error-state",
        label:
          "Add dedicated error UI for phase and idea queries with alert banners, inline retry controls, and logging hooks so the overview doesn't silently fail when data cannot load.",
        completed: false,
      },
      {
        id: "dashboard-empty-widgets",
        label:
          "Show meaningful placeholders in the stats cards when no project is selected, using CTA buttons that drive users to create or select a project.",
        completed: false,
      },
      {
        id: "dashboard-live-refresh",
        label:
          "Introduce live refresh toggles that periodically refetch metrics, showing subtle shimmer states to indicate background updates.",
        completed: false,
      },
      {
        id: "dashboard-deep-dive-modal",
        label:
          "Allow clicking any metric card to open a modal with charts, trendlines, and contextual actions such as creating a follow-up task.",
        completed: false,
      },
    ],
  },
  ProjectsPage: {
    intent:
      "Manage renovation projects for the selected address with tools to create, configure visibility, and prioritize workspaces through engaging, data-rich interactions.",
    title: "Projects page TODOs",
    className: "px-6",
    todos: [
      {
        id: "projects-switch-form",
        label:
          "Bind the public/default switches to form state instead of relying on FormData so their values persist on submit, providing immediate visual feedback.",
        completed: false,
      },
      {
        id: "projects-error-state",
        label:
          "Surface API errors when project queries fail with inline alerts, debug identifiers, and retry buttons so admins understand why the list is empty.",
        completed: false,
      },
      {
        id: "projects-search",
        label:
          "Add search or filtering when an address has many projects, animating the card list as results update for easier navigation.",
        completed: false,
      },
      {
        id: "projects-empty-illustration",
        label:
          "Design an empty-state illustration with a prominent create-project CTA that uses a modal wizard to guide first-time setup.",
        completed: false,
      },
      {
        id: "projects-bulk-actions",
        label:
          "Introduce bulk selection with hoverable action bars so admins can archive or publish multiple projects at once.",
        completed: false,
      },
    ],
  },
  PublicPreviewPage: {
    intent:
      "Preview how a project's public showcase appears, including gating visibility controls before publishing, while mirroring the final landing experience as closely as possible.",
    title: "Public preview TODOs",
    className: "px-6",
    todos: [
      {
        id: "public-preview-selector",
        label:
          "Let admins choose which public project to preview using a searchable dropdown that updates the preview with smooth cross-fades.",
        completed: false,
      },
      {
        id: "public-preview-loading",
        label:
          "Add explicit loading states while phases and ideas load, using skeleton components that match the landing page layout so the overlay doesn't momentarily render empty.",
        completed: false,
      },
      {
        id: "public-preview-error",
        label:
          "Show inline errors when showcase data fails to load to help diagnose visibility settings issues, and provide a toggle to reveal raw API responses for debugging.",
        completed: false,
      },
      {
        id: "public-preview-device-switcher",
        label:
          "Offer device preview toggles (desktop/tablet/mobile) that adjust the viewport frame with animated transitions.",
        completed: false,
      },
      {
        id: "public-preview-share-controls",
        label:
          "Add share controls that generate preview links, show expiration timers, and copy to clipboard with celebratory feedback.",
        completed: false,
      },
    ],
  },
  TasksPage: {
    intent:
      "Track renovation tasks, connect them to phases, and record costs, ideas, and vendor assignments using flexible, real-time controls for prioritization and collaboration.",
    title: "Tasks page TODOs",
    className: "px-6",
    todos: [
      {
        id: "tasks-filtering",
        label:
          "Introduce status/phase filters or a board view so large task lists remain manageable, with animated transitions between list and kanban layouts.",
        completed: false,
      },
      {
        id: "tasks-phase-prereq",
        label:
          "Guide users to create phases before adding tasks by showing inline helper banners, quick create buttons, and deep links when the list is empty.",
        completed: false,
      },
      {
        id: "tasks-error-state",
        label:
          "Surface errors from the task, phase, and vendor queries using toast notifications, inline fallback cards, and a retry bar rather than failing silently.",
        completed: false,
      },
      {
        id: "tasks-bulk-updates",
        label:
          "Enable multi-select with keyboard shortcuts so users can update status, assignee, or due dates in bulk from an action toolbar.",
        completed: false,
      },
      {
        id: "tasks-real-time-collab",
        label:
          "Visualize collaborator presence on tasks with avatars and live typing indicators to support synchronous updates.",
        completed: false,
      },
    ],
  },
  UserManagementPage: {
    intent:
      "Manage project membership and invitations through a responsive admin console that visualizes roles, invitation lifecycles, and collaboration health.",
    title: "User management TODOs",
    className: "px-6",
    todos: [
      {
        id: "user-management-project-switcher",
        label:
          "Add a project selector so admins can switch contexts without relying on the first project auto-select, with a persistent breadcrumb reflecting the active project.",
        completed: false,
      },
      {
        id: "user-management-search",
        label:
          "Provide member filtering or search when projects have long rosters, highlighting match terms inside rows as the user types.",
        completed: false,
      },
      {
        id: "user-management-error",
        label:
          "Expose error messaging for member and invitation queries to highlight permission or network failures, including modals that surface audit IDs for support.",
        completed: false,
      },
      {
        id: "user-management-role-badges",
        label:
          "Render animated role badges with tooltips describing capabilities and allow inline demotion/promotion with confirmation dialogs.",
        completed: false,
      },
      {
        id: "user-management-invite-tracker",
        label:
          "Display an invitation tracker that shows sent, accepted, and expired counts with progress bars and quick resend actions.",
        completed: false,
      },
    ],
  },
  VendorsPage: {
    intent:
      "Catalog vendors attached to the project and equip teams with quick filters, document access, and performance insights to select the right partners.",
    title: "Vendors page TODOs",
    className: "px-6",
    todos: [
      {
        id: "vendors-search",
        label:
          "Add search and sorting for vendor cards so the list scales beyond a handful of entries, with animated reordering and highlighted match terms.",
        completed: false,
      },
      {
        id: "vendors-documents",
        label:
          "Support attaching documents (contracts, insurance) to vendor records for easy reference, including preview thumbnails and status pills.",
        completed: false,
      },
      {
        id: "vendors-error-state",
        label:
          "Surface an error state when vendor queries fail so admins know why the directory is empty, offering contact support links and retry controls.",
        completed: false,
      },
      {
        id: "vendors-review-badges",
        label:
          "Display review badges or average ratings on cards with tooltips summarizing feedback trends and sample comments.",
        completed: false,
      },
      {
        id: "vendors-map-view",
        label:
          "Introduce a map toggle that plots vendor locations with cluster animations and quick directions links.",
        completed: false,
      },
    ],
  },
  NotFound: {
    intent:
      "Inform users when they navigate to an unknown route, offer recovery options, and maintain brand trust through a playful yet purposeful empty state.",
    title: "Not found TODOs",
    todos: [
      {
        id: "not-found-navigation",
        label:
          "Add a button that returns users to the dashboard or home page, complete with hover animations and hotkey support.",
        completed: false,
      },
      {
        id: "not-found-search",
        label:
          "Offer quick links to common areas (projects, tasks) and an inline command palette so recovery from a broken link is easier.",
        completed: false,
      },
      {
        id: "not-found-reporting",
        label:
          "Include a way to report the broken link so the team can wire the missing route, capturing URL context and optional user notes.",
        completed: false,
      },
      {
        id: "not-found-illustration",
        label:
          "Add a subtle animated illustration that fits the RenoVote brand and softens the frustration of getting lost.",
        completed: false,
      },
      {
        id: "not-found-status-check",
        label:
          "Embed a status widget that confirms whether the platform is healthy, differentiating between typos and outages.",
        completed: false,
      },
    ],
  },
};
