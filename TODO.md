# RenoVote mobile readiness

The first photo-first rewrite is implemented. This checklist distinguishes
automated Chromium coverage from the remaining physical-device and form work.

## P0 — shell and responsive geometry

- [x] Rework the left navigation for small screens: use a deliberate mobile
  drawer/bottom navigation pattern, preserve the current route, and close the
  drawer after navigation.
- [x] Define shell breakpoints and layout states for phone, tablet, and desktop;
  do not rely on ad hoc `sm`/`lg` changes per page.
- [x] Make the main content region calculate its available width correctly when
  the navigation is open, collapsed, or hidden. No horizontal page scrolling at
  320px, 390px, 768px, or 1280px viewport widths in fixture-backed Chromium tests.
- [x] Make the top workspace bar reactive: address/project selectors should
  stack or become a compact control row instead of competing with actions.
- [ ] Verify safe-area padding, sticky headers, keyboard focus, and scroll
  locking on iOS Safari and Android Chrome.
- [x] Add viewport smoke coverage for the shell at 320px, 390px, 768px, and
  1280px, including navigation open/close behavior.

## P1 — page layout and density

- [x] Make the journal the landing page, add image-led idea tiles and photo
  dialogs, and move statistics to `/overview`.
- [x] Add an explicit two-photo comparison with touch and keyboard controls.
- [ ] Persist before/after pairings and distinguish progress photos from idea
  images in the data model. The current viewer is session-only.
- [ ] Standardize page containers, mobile gutters, section gaps, and heading
  scales through shared layout primitives.
- [ ] Audit dashboard, projects, phases, tasks, ideas, vendors, budget, profile,
  user management, floorplan, and public preview at phone widths.
- [ ] Replace dense desktop grids with mobile cards or stacked sections where
  data cannot remain legible in columns.
- [ ] Ensure tables and ledger views use intentional contained scrolling or a
  mobile card representation; never allow the body to overflow horizontally.
- [ ] Make all page headers wrap actions predictably, with primary actions still
  reachable and at least a 44px touch target.

## P1 — dialogs, sheets, and forms

- [ ] Make every dialog and sheet fit the viewport with usable internal scroll,
  visible titles, and actions that remain reachable above the keyboard.
- [ ] Convert every multi-column form to one-column-first and verify date,
  select, upload, and textarea controls on touch devices.
- [ ] Review image galleries, floorplan editing, and drawing controls for a
  touch-first interaction model (drag, pinch/zoom, and cancellation).

## P2 — interaction and visual QA

- [ ] Add responsive empty/loading/error states, not just responsive success
  states.
- [ ] Verify motion does not interfere with scrolling or reduced-motion users.
- [ ] Run a real-device pass (or browser emulation with touch enabled) and record
  screenshots for each route at phone and tablet widths.
- [ ] Run `bun run test`, `bun run build`, and `git diff --check` before closing
  this backlog.

## Definition of done

- The shell has an intentional mobile navigation pattern and no accidental
  horizontal overflow at the target phone widths.
- Every route listed above is usable with one hand: navigation, primary action,
  forms, dialogs, scrolling, and back behavior are all clear.
- Responsive behavior is covered by automated viewport checks plus a documented
  touch-device review.
