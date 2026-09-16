# RenoVote product backlog

The first mobile-first/public-showcase pass is in place. This checklist tracks
the remaining device QA, accessibility, and product-polish work instead of
relisting completed refactors.

## P0 — mobile shell and navigation

- [x] Use a responsive/collapsible workspace navigation that preserves the
  current route and closes after navigation.
- [x] Make the workspace header selectors and actions adapt to narrow layouts.
- [x] Reset the page to the top when navigating to a new route.
- [ ] Verify safe-area padding, sticky headers, keyboard focus, and scroll
  locking on iOS Safari and Android Chrome.
- [ ] Confirm there is no horizontal page overflow at 320px, 390px, 768px,
  and 1280px in a real browser pass.

## P1 — public showcase

- [x] Persist task photos separately from task featured images, with optional
  before/after classification and public filtering.
- [x] Replace the old before/after cards with a responsive, click-driven,
  autoplaying accordion gallery.
- [x] Allow the gallery to be selected as the public hero from Showcase
  Settings, with a static-hero fallback when no complete pairs exist.
- [x] Seed a complete public demo with task photos, vendors, cost items,
  featured items, phases, and timeline dates.
- [x] Keep the gallery hero edge-to-edge and prevent the global progress card
  from overlapping it.
- [ ] Add captions/alt-text editing for task photos and expose captions in the
  public gallery.
- [ ] Finish the public address/project presentation and confirm every field
  follows the universal visibility policy.
- [ ] Verify published snapshots always reflect hero mode, task photos, and
  optional sections after editing and publishing.

## P1 — responsive page layout and density

- [ ] Standardize shared page containers, gutters, section gaps, and heading
  scales through layout primitives.
- [ ] Audit dashboard, projects, phases, tasks, ideas, vendors, budget,
  profile, user management, floorplan, and public preview at phone widths.
- [ ] Replace dense desktop grids with stacked cards where columns become hard
  to scan.
- [ ] Give tables and ledger views intentional contained scrolling or a mobile
  card representation; never let the body overflow horizontally.
- [ ] Make all page headers wrap actions predictably with 44px touch targets.
- [ ] Keep the compact global completion card readable while preserving the
  phase breakdown at wider breakpoints.

## P1 — dialogs, sheets, and forms

- [ ] Make every dialog and sheet fit the viewport with usable internal scroll,
  visible titles, and actions reachable above the keyboard.
- [ ] Convert multi-column forms to one-column-first and verify date, select,
  upload, and textarea controls on touch devices.
- [ ] Review image galleries, floorplan editing, and drawing controls for a
  touch-first interaction model (drag, pinch/zoom, and cancellation).

## P2 — interaction, accessibility, and QA

- [ ] Evaluate a ShopSavvy integration for optional product price and
  availability enrichment; keep it behind the product-metadata adapter and
  preserve the saved snapshot when the provider is unavailable.
- [ ] Add responsive empty, loading, and error states for every public-facing
  section.
- [ ] Verify all motion honors reduced-motion preferences and does not interfere
  with scrolling or keyboard navigation.
- [ ] Add focused tests for hero-mode settings, snapshot publication, and the
  public task-photo projection.
- [ ] Run a real-device or touch-enabled browser pass and record screenshots for
  each route at phone and tablet widths.
- [x] Run `bun run test`, `bun run build`, and `git diff --check` for the current
  implementation.

## Definition of done

- The shell and public showcase work one-handed at the target phone widths.
- Public data is driven by the persisted visibility policy and published
  snapshot, with no private task/photo leakage.
- Gallery, timeline, forms, dialogs, and navigation have automated coverage
  plus a documented touch-device review.
