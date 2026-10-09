# RenoVote product backlog

The first mobile-first/public-showcase pass is in place. This checklist tracks
the remaining device QA, accessibility, and product-polish work.

## P0 — mobile shell and navigation

- [x] Verify safe-area padding, sticky headers, keyboard focus, and scroll
  locking. Confirmed in Chromium (touch-emulated, mobile viewport) with new
  regression tests in `tests/browser/mobile.spec.ts`: the workspace header
  stays `position: sticky` and pinned while scrolling, `env(safe-area-inset-*)`
  resolves to a real padding value, opening a dialog sets `body { overflow:
  hidden }` (Radix scroll lock) and restores it on close, and keyboard Tab
  navigation lands on a `:focus-visible` element with a visible ring/outline.
  Still needs a manual pass on physical iOS Safari and Android Chrome — this
  environment has no real devices to confirm rendering quirks (e.g. Safari's
  dynamic toolbar affecting `100vh`/safe-area values).
- [x] Confirm there is no horizontal page overflow at 320px, 390px, 768px,
  and 1280px in a real browser pass. Already covered by the existing
  `routes fit at ${width}px` tests across every route in
  `tests/browser/mobile.spec.ts`; re-ran and confirmed passing (also fixed a
  duplicate-declaration bug in TasksPage.tsx that was breaking this test file
  entirely).

## P1 — public showcase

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

## P0 — decision workflow (articles parity)

The launch articles describe a full decision process, but the product only has a
thumbs total. This is planned as larger features around a new Decision entity:
ideas are bucketed into categories, scored 1-10 ad hoc, and reach a task only
through a decision. A decision can be composite (slots such as trim, cabinet and
countertop colour; winner is the best combination) and runs rounds (rating,
per-slot cull, shortlist ballot, discuss, manual pick). The decision-to-task link is
optional and never owning. See
[`docs/decision-workflow-plan.md`](docs/decision-workflow-plan.md).

- [x] F1 Categories, 1-10 idea scoring, decisions with slots; ideas are independent
  (status and task link derived from decisions; old links migrated)
- [x] F2 Voting engine for household members: rating round, per-slot cull,
  combination scoring, clear/tie/split, discuss, three rounds, manual pick,
  private ballots, strong-stance caps, late ballots, deadlines and reminders
- [x] F3 Decision card, audit history and promotion to tasks (reopen as an edit)
- [x] F4 Shortlist ballot UI (side by side; ideas or whole combinations)
- [x] F5 Purchase tracking: considering / chosen / ordered / delivered / installed
  (a decision's winner makes its products "chosen"), lead time and order-by dates,
  specs, warranty, return policy, batch, receipt link, spares, Purchases page.
  Left in place on purpose: `ideas.actual_cost`, `planned_date`, `reported_at` (cost
  tracking on ideas still works); retire them only if a later change moves that
  data onto purchases.
- [x] F6 Budget health: contingency as its own line, variance, drift and projection,
  biggest overages, committed vs still-movable money, chosen products not yet ordered
- [x] F7a Room uses ("what is this room for?"): on the floorplan, each person writes up to
  five uses privately, then the same rate / set aside / shortlist rounds keep the top
  few (up to five, fewer if fewer have support). Participants chosen per room.
- [ ] F7b Planning templates and records: starter kitchen template (phases, tasks,
  categories, empty decisions, a room brief), live decision checklist, "behind the wall"
  photos, lighting markers on the floorplan. Needs the starter contents from the owner.
- [ ] F8 Guest, RenoVote-account and anonymous voting (voter identities exist; needs
  the upstream participant token, captcha provider, reminders for non-members,
  post-decision polling)
- [ ] Later: linked ideas, per-slot weights, voter exclusion by room/category
- [x] Open questions in the plan resolved (see plan, "Decided")
- Built per [`docs/decision-workflow-design-f1-f2.md`](docs/decision-workflow-design-f1-f2.md)

## Known issues and follow-ups

- [ ] The Decisions, Purchases, Budget health and floorplan room screens have component and API
  tests but have not been clicked through in a real browser.
- [x] Mobile Playwright suite is green (17/17). Fixed: the bottom nav grew to four items in a
  three-column grid, wrapped to two rows and covered the showcase editor's Cancel button; plus
  three stale tests (editor "Title" field, featured-image control, brand markup) and a
  positional locator that broke when the ideas list re-sorted after scoring.
- [x] Idea score docs screenshot captured and added to the English and Italian pages.
- [x] "What is it for?" on a floorplan room is hidden from viewers (server still enforces).
- [x] `selfhost-demo-admin.spec.ts` given a 30s timeout; it only timed out under full-suite load.
- [x] Auto-publish: editing a project on an auto-publish showcase now goes live, exactly once.

- [x] Media is deleted when it would otherwise be orphaned: deleting an address or project removes
  every file uploaded for it, and replacing or removing an image deletes the old one unless an idea,
  task, published version or decision snapshot still uses it (`cleanupUnusedMedia`).
- [ ] Orphan sweep: the storage adapters have no `list()`, so nothing finds objects that were
  uploaded but never recorded (a Worker dying between the put and the insert), or files whose
  deletion failed and were left with their metadata row. Needs `list()` plus a scheduled job that
  skips the shared sample images.
- [ ] No account-deletion feature exists yet; when one is added it must purge the user's uploads
  the same way (`collectOwnedAssetKeys` before, `purgeAssetKeys` after).

## Definition of done

- The shell and public showcase work one-handed at the target phone widths.
- Public data is driven by the persisted visibility policy and published
  snapshot, with no private task/photo leakage.
- Gallery, timeline, forms, dialogs, and navigation have automated coverage
  plus a documented touch-device review.
