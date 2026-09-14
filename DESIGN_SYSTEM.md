# RenoVote design system

RenoVote uses **shadcn/ui (new-york) + Tailwind CSS** as its component
foundation. **SaaS Modern** now has a photo-first, mobile-first direction: a
renovation journal rather than an admin dashboard as the front door.

## Product feeling

Warm, useful, and image-led. Inspiration and renovation photos come first;
costs, tasks, and administration remain accessible as secondary tools. The
journal is `/dashboard`; the original statistics view is `/overview`.

## Visual foundations

- **Color:** quiet neutral canvas, deep ink foregrounds, one confident primary
  accent, and restrained status colors. Semantic tokens (`primary`, `accent`,
  `muted`, `destructive`) are the only colors components should consume.
- **Surfaces:** warm neutral canvas, forest-green primary, restrained borders,
  and clear photo tiles. No blanket card gradients, glass effects, or hover lift.
- **Typography:** Inter/system sans for UI and data; Georgia/system serif for
  journal headlines. Keep the photographic story distinct from utility screens.
- **Shape:** rounded-md controls and rounded-xl cards. Keep radii consistent;
  do not introduce one-off corner values.
- **Depth:** use restrained shadows for overlays and hairline borders for panels.
  Avoid hard black shadows or permanent heavy outlines.

## Motion

Motion is functional: controls transition color and focus states. Do not move
every card on hover or require hover to reveal an action. Respect
`prefers-reduced-motion` globally. Never use motion to delay access to content.

## Responsive behavior

`WorkspaceShell` owns navigation and available content width:

- Below 1024px: Journal, Ideas, Showcase, and More in a safe-area-aware bottom
  bar. More opens a sheet; selecting a destination closes it.
- At 1024px and up: a 220px navigation rail beside `minmax(0, 1fr)` content.
- The top bar has one compact project picker; address and project selectors
  live in its workspace sheet rather than competing for header width.
- Photos use two columns on phones, three from 640px, and four from 1024px.
  Feature content stacks on phones; tools wrap actions and contain table scroll.
- Content reserves space for the fixed bottom bar. Do not hide body overflow to
  disguise layout bugs. Preserve browser zoom and 44px primary touch targets.

Chromium viewport tests cover 320, 390, 768, and 1280px. Physical-device Safari,
virtual keyboards, and floorplan gestures still need their own QA.

## Component rules

- Build new UI from `client/src/components/ui` primitives before adding a new
  component pattern.
- Add page-specific styling with utility classes, but keep color, radius,
  shadow, and motion decisions on the shared tokens.
- Public showcase and owner preview must share the same rendered page and
  presentation rules; preview-only controls belong outside the showcase frame.
- Every interactive element needs a visible keyboard focus state and a reduced
  motion-compatible interaction.
- Photo tiles open details rather than packing edit controls over every image.
  The idea dialog retains existing editing and voting operations.
- Comparison requires explicitly choosing before and after photos; never infer
  renovation history from image order. Pair selections are session-only until
  a persistence model is implemented. The reveal supports touch and arrow keys.
- Developer page checklists are opt-in via `?devNotes=1` in development; they
  are not product content.

## Interaction patterns

- Prefer progressive disclosure with `Sheet`, `Dialog`, `Popover`, and
  `Command` instead of navigating away for secondary actions.
- Use `Resizable` for inspector/editor layouts where users compare content and
  controls side by side.
- Use optimistic feedback, skeletons, and toasts for async operations so the
  workspace feels immediate without hiding errors.
