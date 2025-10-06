# RenovateHub - Home Renovation Project Management Platform

## Overview

RenovateHub is a home renovation project management platform designed to help homeowners manage renovation projects. It integrates visual showcase capabilities with project management tools for idea boards, phase tracking, cost management, and collaborative decision-making. The platform offers both a public-facing showcase and an authenticated dashboard for project owners.

The project's ambition is to streamline the renovation process for homeowners, providing a centralized hub for all project-related activities, from initial inspiration to final execution.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

The frontend is built with React and TypeScript, using Vite. It leverages Shadcn/ui (built on Radix UI) for accessible and customizable components, inspired by Notion, Pinterest, Linear, and Airbnb. Styling is managed with Tailwind CSS, supporting light/dark modes and emphasizing a "visual-first, data-smart" approach.

State management utilizes TanStack Query for server state with optimistic updates and cache invalidation. Wouter handles client-side routing, with primary routes for the public landing page (`/`) and the authenticated dashboard (`/dashboard`). Key patterns include component composition, custom hooks, React Hook Form with Zod validation, and toast notifications.

### Backend Architecture

The backend is developed with Express.js and TypeScript on Node.js, offering a RESTful API. Authentication uses Replit OAuth (OpenID Connect) with Passport.js and express-session for session management, backed by a PostgreSQL session store.

A storage abstraction layer (IStorage interface) with a repository pattern separates business logic from database operations. File uploads are handled by Multer, sending assets to S3-compatible storage.

### Database Architecture

PostgreSQL, accessed via Neon serverless driver, serves as the primary database. Drizzle ORM provides type-safe queries and schema management. The schema includes tables for users, projects, phases, ideas, votes, floorplan rooms, and cost items, with appropriate foreign key relationships and cascade deletion. Drizzle Kit is used for schema migrations.

### Key Features and Design Decisions

- **Address-Scoped Architecture**: Projects are scoped by `addressId`, allowing users to manage multiple properties. An `AddressContext` and `AddressSwitcher` component facilitate switching between addresses, dynamically filtering project data.
- **Project-Aware Login Redirect**: Preserves project context across login, automatically directing users to the dashboard for a specific project they were viewing publicly.
- **Sidebar Navigation**: Replaced tab navigation with a clean, sidebar-based system for dedicated pages like Ideas, Floorplan, Budget, Phases, and Tasks.
- **Two-Tier Visibility System**: Provides granular control over public content. Global default visibility settings (for price, progress, dates) can be overridden for individual items (phases, ideas), allowing for selective public showcasing.
- **Public/Private Visibility**: `isPublic` flag on projects, phases, and ideas, defaulting to private, gives fine-grained control over what content is visible on the public showcase.
- **Interactive Timeline Scrubber**: Visualizes project phases and ideas chronologically, allowing users to "time-travel" through the project's evolution, with dynamic coloring and budget display based on the selected date.
- **Redesigned Public Landing Page**: Features an interactive floorplan for filtering ideas by room, and organized sections for "Before," "Current," and "Planned" ideas.
- **Direct Public Preview with Header Controls**: The Public Preview page (`/public-preview`) shows the public showcase directly without intermediate buttons or floating controls. Preview-specific controls (version history, publish, and settings) are integrated into the main application header next to the address switcher, appearing only when viewing the preview page.
- **In-Place Project Creation**: A reusable `CreateProjectDialog` component allows users to create projects from any page without navigation, improving workflow continuity across dashboard pages.

## External Dependencies

- **Authentication**: Replit OAuth, Passport.js
- **Database**: Neon Serverless PostgreSQL, Drizzle ORM
- **File Storage**: AWS SDK S3 Client, Cloudflare R2
- **UI Components**: Radix UI, Shadcn/ui, Tailwind CSS, Lucide React
- **Development Tools**: Vite, TypeScript, ESBuild, Zod, date-fns