# RenovateHub - Home Renovation Project Management Platform

## Overview

RenovateHub is a home renovation project management platform that combines visual showcase capabilities with powerful project management tools. The application allows homeowners to manage renovation projects through idea boards, phase tracking, cost management, and collaborative decision-making. It features both a public-facing showcase view and an authenticated dashboard for project owners.

The platform is built as a full-stack web application with a React frontend and Express backend, using PostgreSQL for data persistence and S3-compatible storage for media assets.

## User Preferences

Preferred communication style: Simple, everyday language.

## Recent Changes

### October 5, 2025 - Project-Aware Login Redirect System
- **Feature**: Context-aware authentication flow that preserves project context across login
- **User Experience**: When users click "Login to Manage" from a public project showcase, they are automatically taken to the admin dashboard for that specific project after authentication
- **Implementation Flow**:
  1. PublicHeader accepts `projectId` prop and passes it as query parameter to `/api/login`
  2. Login endpoint stores `projectId` in session as `returnToProjectId` before OAuth redirect
  3. OAuth callback moves `returnToProjectId` to `preferredProjectId` and redirects to `/dashboard`
  4. `/api/projects` endpoint checks for `preferredProjectId` and reorders projects list to place it first
  5. Since all dashboard pages use `projects?.[0]` as current project, preferred project becomes active
  6. Session variables are cleared after use to prevent stale data
- **Security**: Session-based approach ensures project preference is server-validated and user-scoped
- **API Changes**:
  - `/api/login` accepts optional `projectId` query parameter
  - `/api/projects` returns reordered list based on `preferredProjectId` session variable
- **Testing**: End-to-end test confirms login redirect, project ordering, and dashboard activation

### October 5, 2025 - Navigation Restructure with Sidebar
- **Feature**: Removed secondary tab navigation and implemented clean sidebar-based navigation
- **Pages Created**: Dedicated pages for each major feature:
  - IdeasPage - Browse and manage renovation ideas
  - FloorplanPage - Interactive floorplan with room filtering
  - BudgetPage - Cost tracking and budget management
  - PhasesPage - Phase timeline and progress tracking
  - TasksPage - Task management per phase
  - VendorsPage - Vendor management and contacts
  - UserManagementPage - Team collaboration and permissions
  - ProfilePage - User profile and settings
- **Navigation Improvements**:
  - Sidebar active state highlighting with query parameter support
  - Profile moved to bottom of sidebar for better UX
  - Query parameter handling for room filtering (floorplan → ideas navigation)
- **Authentication Flow**:
  - Fixed logout functionality with proper `POST /api/auth/logout` endpoint
  - Session destruction and secure cookie clearing
  - Proper error handling with 500 status on failure

### October 4, 2025 - Inline Preview with Two-Tier Visibility System
- **Feature**: Live inline preview of public showcase with unified visibility management combining global defaults and per-item overrides
- **Schema Changes**:
  - `project_visibility_settings` table with global defaults for new items
  - `phase_visibility_overrides` and `idea_visibility_overrides` tables for per-item customization
  - Override fields (showPrice, showProgress, showDates) are nullable - null means use global default
- **Dashboard UI**:
  - Redesigned "Publish" view shows split-screen layout within dashboard (sidebar remains visible)
  - Left pane: Live preview of LandingPage with PreviewModeContext enabling gear icons on cards
  - Right pane: Unified settings panel combining global defaults and stats
  - Click gear icons on preview items to open per-item override drawer
- **Visibility Logic**: Two-tier precedence system
  - Global defaults: "Defaults for New Items" panel controls what newly created content inherits
  - Per-item overrides: Click gear icon on any item to override global defaults for that specific item
  - Override precedence: If override exists and is not null, it takes precedence over global setting
- **Security Architecture**:
  - Public endpoints (`/api/projects/default/*`) return ONLY items with `isPublic: true` 
  - Public endpoints apply visibility settings to filter which fields are shown (price, progress, dates)
  - Preview mode (authenticated only) shows ALL items including private ones for editing
  - Edit controls (gear icons, edit dialogs) ONLY render when `inPreviewMode: true` (requires authentication)
  - Two-layer security: isPublic flag controls item visibility, visibility settings control field visibility
- **API Endpoints**:
  - `/api/projects/:projectId/visibility-settings` - Global defaults CRUD (authenticated)
  - `/api/phases/:phaseId/visibility-override` - Phase-specific override CRUD (authenticated)
  - `/api/ideas/:ideaId/visibility-override` - Idea-specific override CRUD (authenticated)
  - `/api/projects/:projectId/phase-visibility-overrides` - Batch fetch all phase overrides (authenticated)
  - `/api/projects/:projectId/idea-visibility-overrides` - Batch fetch all idea overrides (authenticated)
  - `/api/projects/default/phases` - Public phases (unauthenticated, returns all fields for isPublic items)
  - `/api/projects/default/ideas` - Public ideas (unauthenticated, returns all fields for isPublic items)
- **Query Invalidation**: All visibility mutations invalidate relevant queries ensuring preview updates instantly
- **User Control**: Complete granular control - set sensible defaults for new content, then customize individual items as needed

### October 4, 2025 - Public/Private Visibility System
- **Feature**: Added comprehensive visibility control system for fine-grained content publishing
- **Schema Changes**: Added `isPublic` boolean field (default: false) to projects, phases, and ideas
- **API Endpoints**: Created visibility toggle endpoints:
  - `PATCH /api/projects/:id/visibility` - Toggle project visibility
  - `PATCH /api/phases/:id/visibility` - Toggle phase visibility
  - `PATCH /api/ideas/:id/visibility` - Toggle idea visibility
- **Public Showcase**: Updated public landing routes to filter only public items:
  - `/api/projects/default/phases` - Returns only public phases
  - `/api/projects/default/ideas` - Returns only public ideas
  - `/api/projects/default/floorplan-rooms` - Returns floorplan rooms for public showcase
- **UI Components**: 
  - Added visibility badges to IdeaCard and PhaseCard (Globe icon = public, Lock icon = private)
  - Added visibility toggle switches in edit dialogs with descriptive help text
  - Privacy-first approach: all items default to private until explicitly made public
- **User Control**: Owners can independently control visibility for each phase and idea, allowing selective showcase content

### October 4, 2025 - Interactive Timeline Scrubber
- **Feature**: Horizontal timeline scrubber for time-traveling through the project schedule
- **Schema Changes**: Added date fields to enable chronological visualization:
  - `startDate` and `endDate` fields added to phases table
  - `plannedDate` field added to ideas table
- **Timeline Visualization**:
  - Horizontal slider control that defaults to today's date (clamped within project range)
  - Phases rendered as horizontal bars spanning their start/end dates
  - Ideas displayed as small dot markers positioned at their planned dates within phase bars
  - Dynamic phase coloring based on relationship to selected date (completed=green, active=blue, upcoming=gray)
- **Budget Display**: Shows cumulative budget up to the selected date and total project budget
- **User Experience**: Scrub through time to see project evolution from start to end
- **Technical Implementation**: 
  - Synchronization logic ensures slider and date stay in sync when phase data loads
  - Guards against zero-length date ranges to prevent layout issues
  - Minimum 2% phase width for visibility
  - Idea markers clamped within 0-100% of phase width

### October 4, 2025 - Redesigned Public Landing Page
- **Layout**: Complete redesign of public showcase page with new information hierarchy
- **Interactive Floorplan**: Top section displays floorplan with clickable room buttons for filtering ideas by location
- **Idea Sections**: Three main sections (Before, Current, Planned) displaying only ideas filtered by status with toggle controls
- **Room Filtering**: Ideas can be filtered by selecting rooms from the interactive floorplan
- **User Experience**: Visual-first approach with floorplan → timeline → idea galleries flow

## System Architecture

### Frontend Architecture

**Framework**: React with TypeScript, using Vite as the build tool and development server.

**UI Component Library**: Shadcn/ui components built on top of Radix UI primitives, providing accessible and customizable components with a design system inspired by Notion (organization), Pinterest (visual discovery), Linear (clean aesthetics), and Airbnb (property showcase).

**Styling**: Tailwind CSS with custom design tokens supporting light/dark modes. The design emphasizes a "visual-first, data-smart" approach with progressive disclosure of features.

**State Management**: TanStack Query (React Query) for server state management, with optimistic updates and automatic cache invalidation.

**Routing**: Wouter for lightweight client-side routing with two main routes:
- `/` - Landing page (public showcase or authenticated dashboard)
- `/dashboard` - Authenticated project dashboard

**Key Design Patterns**:
- Component composition with reusable UI primitives
- Custom hooks for shared logic (authentication, mobile detection)
- Form handling with React Hook Form and Zod validation
- Toast notifications for user feedback
- Default placeholder images for ideas without uploaded photos (gradient backgrounds using theme colors)

### Backend Architecture

**Framework**: Express.js with TypeScript running on Node.js

**API Design**: RESTful API with the following key endpoints:
- `/api/auth/*` - Authentication (Replit OAuth)
- `/api/projects/*` - Project CRUD operations
- `/api/phases/*` - Phase management
- `/api/ideas/*` - Idea management with voting
- `/api/votes/*` - Voting system
- `/api/upload/*` - File uploads to S3
- `/api/floorplan-rooms/*` - Floorplan room annotations
- `/api/cost-items/*` - Cost tracking

**Authentication**: Replit OAuth using OpenID Connect with Passport.js strategy. Session management uses express-session with PostgreSQL session store (connect-pg-simple).

**Data Access Layer**: Storage abstraction layer (IStorage interface) providing clean separation between business logic and database operations. Implements repository pattern for all entity types.

**File Upload**: Multer for multipart form handling, with uploads sent to S3-compatible storage (Cloudflare R2).

### Database Architecture

**Database**: PostgreSQL via Neon serverless driver with WebSocket support

**ORM**: Drizzle ORM for type-safe database queries and schema management

**Schema Design**:
- `users` - User profiles from OAuth
- `sessions` - Express session storage
- `projects` - Top-level renovation projects
- `phases` - Project phases with progress tracking (includes startDate, endDate for timeline)
- `ideas` - Renovation ideas with images (includes plannedDate for timeline markers)
- `votes` - User votes on ideas
- `floorplan_rooms` - Room annotations on floorplans
- `cost_items` - Budget tracking per phase

**Key Relationships**:
- One-to-many: User → Projects, Project → Phases, Project → Ideas, Phase → CostItems
- Many-to-one: Vote → User, Vote → Idea
- All foreign keys use cascade deletion for data integrity

**Migration Strategy**: Drizzle Kit for schema migrations with `drizzle-kit push` for development

### External Dependencies

**Authentication & Identity**:
- Replit OAuth (OpenID Connect) - Primary authentication provider
- Session storage in PostgreSQL

**File Storage**:
- AWS SDK S3 Client - Interface for object storage
- Cloudflare R2 - S3-compatible object storage for images and floorplans
- Environment variables: `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`

**Database**:
- Neon Serverless PostgreSQL - Primary database
- Environment variable: `DATABASE_URL`

**UI Components & Styling**:
- Radix UI - Accessible component primitives
- Tailwind CSS - Utility-first CSS framework
- Lucide React - Icon library
- Google Fonts (DM Sans, Geist Mono, Fira Code, Architects Daughter)

**Development Tools**:
- Replit-specific plugins: Cartographer, Dev Banner, Runtime Error Modal (development only)
- TypeScript for type safety across the stack
- ESBuild for server bundling in production

**Key Dependencies**:
- `@tanstack/react-query` - Server state management
- `wouter` - Lightweight routing
- `drizzle-orm` - Type-safe ORM
- `multer` - File upload handling
- `passport` - Authentication middleware
- `zod` - Schema validation
- `date-fns` - Date manipulation