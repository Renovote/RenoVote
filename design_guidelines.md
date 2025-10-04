# Design Guidelines: Home Renovation Project Management Platform

## Design Approach

**Selected Approach: Hybrid Reference-Based**
- **Primary References**: Notion (project organization), Pinterest (idea boards), Airbnb (property showcase), Linear (clean dashboard aesthetics)
- **Rationale**: This platform requires both visual appeal for showcasing renovation ideas and efficient utility for project management. We'll blend Pinterest's visual discovery with Linear's clean data presentation.

**Core Design Principles:**
1. **Visual-First, Data-Smart**: Lead with imagery and visual hierarchy, but make data scannable and actionable
2. **Progressive Disclosure**: Public showcase is inspiring; authenticated views reveal powerful management tools
3. **Trust & Transparency**: Cost tracking and progress must feel authoritative and precise
4. **Collaborative Clarity**: Voting and feedback mechanisms should be intuitive and encouraging

---

## Color Palette

### Light Mode
- **Primary Brand**: 24 88% 45% (Deep teal - trust, precision, construction)
- **Primary Hover**: 24 88% 38%
- **Secondary**: 200 18% 46% (Muted slate - professional, architectural)
- **Accent**: 32 95% 55% (Warm terracotta - creative decisions, approved items)
- **Success**: 142 76% 36% (Budget under, approved)
- **Warning**: 38 92% 50% (Pending review, cost alerts)
- **Danger**: 0 84% 60% (Over budget, rejected)
- **Background Base**: 0 0% 100%
- **Background Elevated**: 210 20% 98%
- **Text Primary**: 222 47% 11%
- **Text Secondary**: 215 14% 34%
- **Border**: 214 32% 91%

### Dark Mode
- **Primary Brand**: 24 84% 60%
- **Primary Hover**: 24 84% 68%
- **Secondary**: 200 10% 58%
- **Accent**: 32 90% 62%
- **Success**: 142 71% 45%
- **Warning**: 38 88% 58%
- **Danger**: 0 72% 65%
- **Background Base**: 222 47% 11%
- **Background Elevated**: 217 33% 17%
- **Text Primary**: 210 20% 98%
- **Text Secondary**: 218 11% 65%
- **Border**: 217 19% 27%

---

## Typography

**Font Families:**
- **Primary (UI/Body)**: 'Inter', system-ui, sans-serif (via Google Fonts)
- **Display (Headers)**: 'Cabinet Grotesk', 'Inter', sans-serif (via Google Fonts)
- **Monospace (Data/Costs)**: 'JetBrains Mono', 'Courier New', monospace (for precise numbers)

**Type Scale:**
- **Hero/Display**: text-6xl font-bold (60px) - Project titles, hero headlines
- **Page Title**: text-4xl font-bold (36px) - Phase names, main sections
- **Section Header**: text-2xl font-semibold (24px) - Card headers, subsections
- **Body Large**: text-lg font-normal (18px) - Descriptions, primary content
- **Body**: text-base font-normal (16px) - Standard UI text
- **Small**: text-sm font-medium (14px) - Labels, metadata
- **Tiny**: text-xs font-medium (12px) - Captions, timestamps

---

## Layout System

**Spacing Primitives**: Tailwind units of 2, 4, 6, 8, 12, 16, 20, 24 for consistent rhythm
- **Micro spacing** (2, 4): Icon-text gaps, tight button padding
- **Component spacing** (6, 8): Card padding, form field gaps
- **Section spacing** (12, 16, 20): Between major UI groups
- **Page spacing** (24, 32): Vertical section padding

**Grid System:**
- **Public Showcase**: Full-width hero, max-w-7xl container, 12-column grid
- **Dashboard**: Sidebar (w-64) + main content (flex-1), max-w-screen-2xl
- **Idea Board**: Masonry grid with columns-1 md:columns-2 lg:columns-3 xl:columns-4
- **Responsive Breakpoints**: Mobile-first, md: 768px, lg: 1024px, xl: 1280px, 2xl: 1536px

---

## Component Library

### Navigation
- **Public Header**: Fixed top, glass-morphism effect (backdrop-blur-xl bg-white/80 dark:bg-gray-900/80), logo left, nav center, CTA right
- **Dashboard Sidebar**: Fixed left, collapsible on mobile, project switcher at top, phase list with progress indicators
- **Breadcrumbs**: For deep navigation in project structure

### Cards & Containers
- **Idea Card**: Pinterest-style with image, title overlay on hover, vote count badge, room tags as pills, shadow-lg on hover
- **Phase Card**: Horizontal layout, status indicator (colored left border 4px), progress bar, cost summary, action buttons right-aligned
- **Cost Breakdown Card**: Tabular layout with alternating row backgrounds, monospace numbers right-aligned, totals in bold
- **Floorplan Container**: Full-width with zoom controls, room markers as interactive tooltips, phase color coding

### Forms & Inputs
- **Text Inputs**: Rounded-lg, border-2, focus:ring-4 with primary color, dark mode with bg-gray-800 and proper contrast
- **File Upload**: Drag-and-drop zone with dashed border, preview thumbnails in grid
- **Voting Buttons**: Large thumb icons (up/down), count in between, active state with accent color fill
- **Cost Input**: Monospace font, $ prefix, thousands separator, validation states (green=under budget, red=over)

### Data Display
- **Progress Bar**: h-2 rounded-full with gradient fill (from-primary-500 to-primary-600), background with opacity
- **Status Badge**: Rounded-full px-3 py-1 text-xs font-semibold, color-coded (gray=pending, accent=approved, success=completed)
- **Stats Dashboard**: 4-column grid on desktop, 2 on tablet, 1 on mobile, large numbers with labels below, subtle background cards
- **Timeline**: Vertical on mobile, horizontal on desktop, connecting lines between phases, current phase highlighted

### Overlays & Modals
- **Idea Detail Modal**: Full-screen on mobile, centered lg:max-w-4xl on desktop, image gallery at top, content scrollable
- **Cost Editor**: Side drawer (w-full md:w-96), slides from right, backdrop with backdrop-blur-sm
- **Confirmation Dialogs**: Centered, max-w-md, danger actions with red accent

### Interactive Elements
- **Primary Button**: bg-primary-500 hover:bg-primary-600, rounded-lg px-6 py-3, font-semibold, shadow-md hover:shadow-lg
- **Secondary Button**: border-2 border-gray-300 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800
- **Icon Button**: p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800, transition-colors
- **Vote Counter**: Interactive, haptic feedback feel, number animates on change

---

## Images & Visual Assets

### Hero Section
- **Public Landing**: Large full-width hero (h-screen or min-h-[600px]) showcasing main project image with overlay gradient (from-black/60 via-black/30 to-transparent), centered title and tagline, "View Project" CTA with blurred background (backdrop-blur-md bg-white/20)

### Throughout Platform
- **Floorplan Image**: High-quality architectural rendering, interactive markers overlay, zoom functionality required
- **Idea Board Images**: User-uploaded inspiration photos, consistent aspect ratio cropping (4:3 or 1:1), lazy loading
- **Progress Photos**: Before/after comparisons in slider component, timestamped overlay
- **Material Thumbnails**: Small square images (64x64) for materials list
- **Empty States**: Custom illustrations for "no ideas yet", "no phases", encouraging creation

### Image Treatment
- All uploaded images: rounded-lg, shadow-sm, aspect-ratio maintained
- Interactive images: brightness-90 hover:brightness-100, scale-105 on hover with overflow-hidden parent
- Failed uploads: placeholder with icon and "Upload failed" message

---

## Key Interactions

**Animations**: Minimal and purposeful only
- Card hover: translate-y-[-2px] and shadow intensity increase
- Modal enter/exit: fade + scale from 95% to 100%
- Vote button: scale-110 active state with spring physics feel
- Progress bar: animate width changes over 400ms ease-out
- NO continuous animations, parallax, or scroll-triggered effects

**Micro-interactions:**
- Success feedback: green checkmark animation on approval
- Cost updates: number count-up animation
- Phase completion: confetti burst (single use, then checkmark)

This design system creates a professional, trustworthy platform that balances visual inspiration with data-driven decision making.