# Decision workflow: F1 + F2 design (schema, engine, API)

Status: draft, 2026-10-08. All six slices are built (see "Built" sections). Implements F1 and F2 of
[`decision-workflow-plan.md`](decision-workflow-plan.md). Read that first for the
why and the product rules; this file is the how.

## Scope

In scope:

- Independent ideas with association links (categories, rooms, decision slots,
  promotions) and ad hoc 1-10 scoring.
- Decisions with slots, the round runner, rating round, per-slot cull,
  combination scoring, the four-stance shortlist ballot (data and API; minimal UI),
  Discuss, dead end, manual pick, override log, deadlines and household reminders.
- Household voters only (members). Ballots reference a `voter_identities` row from
  day one so F8 (guests, RenoVote accounts, anonymous) adds rows, not a migration.

Out of scope here (later features):

- F3 task promotion behavior beyond creating the `promotions` table and migrating
  old links; F4 polished ballot UI; F5/F6 purchasing and budget; F8 non-member
  voters, captcha and post-decision polling.

## Conventions this design follows

- Three storage layers must stay in sync: the Postgres Drizzle schema
  (`server/database/schema.ts`), the SQLite/libSQL/D1 DDL (`sql/schema.sql`), and
  the idempotent bootstrap (`server/sql-bootstrap.ts`, which also holds the
  `ALTER`/backfill steps). Each new table is added to all three.
- Ids are text from `generateId`; booleans are `INTEGER` in SQLite; JSON is
  `TEXT` in SQLite and `jsonb` in Postgres.
- Routes stay thin and call services; services call `storage` (the adapter);
  no driver calls in routes (AGENTS.md). Permissions go through
  `canAccessProject` (`server/services/project-access.ts`).
- Tenancy: each deployment serves one tenant, so no tenant column is needed;
  every table scopes through `project_id`, and every route validates the id
  against the caller's access server-side, never trusting browser-supplied ids.
- Client-facing shapes live in `contracts/decisions.ts` (zod), imported as
  `@contracts/decisions`.

## Schema

### Changes to existing tables (expand, then contract)

`ideas` keeps its own facts: `title`, `description`, `image_urls`,
`estimated_cost`, `is_public`, `is_archived`, `archived_at`, `created_by_id`.
Mapping to the plan's "active / archived" state: reuse `is_archived`; no new column.

Removed in the contract step: `task_id` (and its `ON DELETE CASCADE`), `status`,
`actual_cost`, `planned_date`, `reported_at`. `verified` is reviewed during the
build (keep if still used by the showcase).

`votes` (the +1/-1 table) is replaced by `idea_scores` and `ballots`, then dropped.

### New tables

All `ON DELETE` rules remove only the link, never the other side.

**`categories`**: `id`, `project_id` (FK cascade), `name`, `sort_order`,
`created_by_id`, `created_at`. `UNIQUE(project_id, name)`.

**`idea_categories`**: `id`, `idea_id` (FK cascade), `category_id` (FK cascade),
`UNIQUE(idea_id, category_id)`. Pattern follows `idea_vendors`.

**`idea_rooms`**: `id`, `idea_id` (FK cascade), `room_id` (FK to
`floorplan_rooms`, cascade), `UNIQUE(idea_id, room_id)`.

**`idea_scores`** (ad hoc scoring, members only): `id`, `idea_id` (cascade),
`user_id` (cascade), `score` (1-10), `created_at`, `updated_at`,
`UNIQUE(idea_id, user_id)`. `CHECK (score BETWEEN 1 AND 10)`.

**`decisions`**:

| Column | Notes |
|---|---|
| `id`, `project_id` | project FK, cascade |
| `title`, `description` | |
| `status` | `collecting`, `voting`, `discussing`, `needs_call`, `decided` |
| `current_round` | 0 while collecting, then 1-3 |
| `current_cycle` | starts at 1; increments each time the decision returns to collecting (drawing board or reopen), so round numbers can restart without colliding |
| `settings` | JSON validated by the zod `DecisionSettings` contract: ballot target, strong-stance caps, private-until-close, seed-from-scores, deadline mode, late ballots, pool config, weights, promotion mode |
| `due_at` | optional deadline for the current round |
| `outcome_mode` | `automatic`, `vote`, `manual`, `migrated`; null until decided |
| `decided_at`, `decided_by_user_id` | null user = automatic |
| `version` | integer for optimistic locking on lifecycle changes |
| `created_by_id`, `created_at`, `updated_at` | |

**`decision_slots`**: `id`, `decision_id` (cascade), `name`, `sort_order`,
`weight` (default 1).

**`decision_slot_ideas`** (the candidate link; ballots hang off it): `id`,
`slot_id` (cascade), `idea_id` (cascade), `state` (`candidate`, `declined`,
`won`), `declined_in_round`, `decline_reason` (JSON: rule and numbers),
`added_by_id`, `created_at`, `UNIQUE(slot_id, idea_id)`.

**`decision_rounds`**: `id`, `decision_id` (cascade), `cycle`, `number` (1-3), `method`
(`rating`, `stance`), `target` (`ideas`, `combinations`), `status` (`open`,
`closed`), `opened_at`, `closes_at`, `closed_at`, `close_reason`
(`all_voted`, `deadline`, `manual`), `closed_by_user_id`, `result` (JSON
snapshot written on close: per-link and per-combination totals by pool, cull
outcome, classification), `UNIQUE(decision_id, cycle, number)`.

The `result` snapshot is the audit record. Deleting an idea cascades its
candidate link and ballots but never the snapshot, so the decision card still
reads correctly.

**`voter_identities`**: `id`, `kind` (`member`, later `guest`, `account`,
`anonymous`), `user_id` (FK, `SET NULL`; unique when set), `upstream_subject`,
`display_name`, `email`, `metadata` (JSON), `created_at`. In F2 a member's
identity is created lazily the first time they vote or are rostered.

**`decision_voters`** (roster): `id`, `decision_id` (cascade),
`voter_identity_id` (cascade), `pool`, `required` (blocks a round), `invited_at`,
`last_reminder_at`, `UNIQUE(decision_id, voter_identity_id)`. The household roster is
**frozen when the vote opens**, so later membership changes do not move the
"everyone voted" denominator.

**`ballots`**: `id`, `round_id` (cascade), `voter_identity_id` (cascade),
`slot_idea_id` (nullable FK cascade), `combination_key` (nullable text, the sorted
slot-idea ids joined), `value` integer, `pool`, `is_late`, `is_seeded`,
`invalidated_at`, `invalidated_by`, `metadata` (JSON), `created_at`, `updated_at`.
`CHECK` exactly one of `slot_idea_id` / `combination_key` is set. Unique per
`(round_id, voter_identity_id, slot_idea_id)` and per
`(round_id, voter_identity_id, combination_key)`. Values: rating 1-10, stance
-2, -1, +1, +2 (no 0; blank means no ballot). Validated against the round's method
in the service, with a loose `CHECK (value BETWEEN -2 AND 10)` in the database.

**`ballot_submissions`**: `id`, `round_id` (cascade), `voter_identity_id`
(cascade), `submitted_at`, `is_late`, `UNIQUE(round_id, voter_identity_id)`.
"Voted" means a submission row exists; partial ballots can be saved but do not
count as finished.

**`decision_events`** (audit and override log): `id`, `decision_id` (cascade),
`type`, `actor_user_id` (`SET NULL`), `payload` (JSON), `created_at`. Types include
`opened`, `round_closed`, `culled`, `auto_decided`, `ready`, `revote`, `restored`,
`winner_set`, `reopened`, `drawing_board`, `ballot_invalidated`.

**`promotions`** (created now, used heavily by F3): `id`, `decision_id`
(`SET NULL`), `slot_id` (`SET NULL`), `idea_id` (`SET NULL`), `task_id` (`SET NULL`),
`snapshot` (JSON: idea title, product, price, image), `created_at`.

## Pure engine

Everything that decides an outcome is a pure function with no database access,
in `server/services/decisions/`. This is where the correctness risk is, so it is
built first and tested hardest.

| Module | Responsibility |
|---|---|
| `constants.ts` | Named thresholds (below) |
| `scoring.ts` | Aggregate ballots to per-idea scores by pool and combined; pool and slot weights |
| `cull.ts` | Per-slot decline decisions after round 1 |
| `combinations.ts` | Enumerate and score combinations of survivors; report the count |
| `classify.ts` | Clear winner / close tie / split, with the reasons |
| `eligibility.ts` | Rule list `(decision, slot, voter) -> allowed`; v1 ships role rules |
| `rounds.ts` | Lifecycle state machine: legal transitions and their guards |

### Built (slice 0)

`contracts/decisions.ts` and `server/services/decisions/` (constants, types,
scoring, cull, combinations, classify, eligibility, rounds, evaluate) with
`tests/server/decisions-engine.spec.ts`. The main entry point is
`evaluateRound(input)`, which takes the ballots for a closed round and returns the
outcome (`auto_decided`, `advance`, `clear`, `no_clear`), who was declined and why,
the ranked combinations (official and "with late ballots"), and a score snapshot
for the record. `transition(state, event)` is the lifecycle state machine.

Decisions made while building it:

- Round 1 always rates individual ideas. The `ballotTarget` setting (ideas or
  combinations) applies to the shortlist rounds 2-3, which matches the plan's
  "use Ideas for round 1 and Combinations for the shortlist round".
- A slot with a single surviving idea has no ballot and is skipped when scoring
  combinations, identically for every combination, so it cannot bias the ranking.
- A polarized idea or too many objections make a *split*; a thin lead is a *tie*;
  there is no separate "no ballots" kind, it reports a tie with reason `no_ballots`.
- Enumeration refuses past 5,000 combinations with `CombinationLimitError`.

### Built (slice 1)

Ad hoc 1-10 scoring, categories and idea rooms. The old thumbs are gone from the
product; the `votes` table is kept only so the one-time backfill can read it, and
is dropped in slice 6.

- Tables: `categories`, `idea_categories`, `idea_rooms`, `idea_scores`, and
  `data_migrations` (a marker so the votes-to-scores backfill runs exactly once).
  Added to the Drizzle schema and to the SQLite and Postgres bootstrap lists.
- API: `PUT/DELETE /api/ideas/:id/score`, `PUT /api/ideas/:id/categories`,
  `PUT /api/ideas/:id/rooms`, and category CRUD. Idea list endpoints now return
  `myScore`, `scoreAverage`, `scoreCount`, `categoryIds`, `roomIds` and `rooms`.
  The public showcase returns the summary only.
- Scoring never closes. Approving or rejecting an idea no longer stops people
  scoring it; an archived idea still cannot be scored.
- Rooms: the Add Idea dialog's room picker never saved anything (`rooms` was not a
  column), so the Ideas page room filter could not work. Rooms are now saved as
  `idea_rooms` links.
- Still on `ideas` until decisions replace them: `task_id`, `status`,
  `actual_cost`, `planned_date`, `reported_at`. These move in slices 2-6.
- Not done in this slice: the `promotions` table (slice 2, with decisions).

### Built (slices 2-6)

- **Decisions and slots** (`decisions`, `decision_slots`, `decision_slot_ideas`), the
  open-decisions list, and the non-blocking "also in another open decision" notice.
- **Round runner** (`server/services/decision-rounds.ts`): open with a frozen
  household roster, ballots (ratings, four stances, whole combinations), strong-stance
  caps per decision or slot, private-until-close enforced on the server, close by
  everyone-voted / deadline / manual, cull, auto-decide, shortlist, discuss, round 3,
  needs-call, manual pick (any state), restore, drawing board (new cycle), reopen.
  Lifecycle changes use a compare-and-swap on `version`; closing a round claims it
  with a conditional update, so a deadline sweep and a manual close cannot both win.
- **Late ballots** are stored and flagged, never change the official result, and are
  shown as a separate "with late ballots" ranking. A voter who submitted on time
  cannot rewrite their ballot after the round closes (`already_voted`).
- **Scheduler** (`decision-scheduler.ts`): closes overdue rounds, sends reminders 24h
  and 2h before a deadline (once per window, retried if mail fails), and emails
  household members when a vote opens. Hooked to the Node interval and the Worker
  `scheduled` handler. Two editable email templates were added.
- **Promotion** (`decision-promotion.ts`): turn a decided decision into one task or
  one per slot, or attach to an existing task. Promotions are optional links with a
  snapshot; deleting a task, idea or decision only detaches. Detach by promotion id
  works even after the decision is gone.
- **Idea contract**: `ideas.task_id` and `ideas.status` are no longer stored. They are
  derived (`server/idea-links.ts`) and the API keeps returning `status`, `taskId` and
  `taskIds`, so snapshots and the showcase did not change shape. A one-time migration
  turns approved / in-progress task-linked ideas into decided decisions
  (`outcome_mode = migrated`), then clears the legacy link. SQLite-family databases
  keep the two legacy columns as empty, inert columns (SQLite cannot drop a column
  with a foreign key without rebuilding the table); Postgres drops them. The old
  `votes` table is dropped after its one-time backfill.
- **Not changed on purpose**: `ideas.actual_cost`, `planned_date` and `reported_at`
  stay until purchase tracking and budget (F5/F6) replace them, because nothing else
  holds that data yet. Archiving a task no longer archives its ideas.
- **UI**: Decisions list and detail pages, setup (slots, candidates, settings), the
  ballot form, round results with the per-person reveal, collaborator controls,
  the decision card and promotion, and history.

Decisions made while building:

- Culling was too aggressive for small fields, so `CULL_MIN_RANGE` is 2.0 and a cull
  never leaves one survivor unless it leads by `DECISIVE_LEAD` (3.0).
- A collaborator can pick a winner from any state, including collecting.
- Reopening returns to collecting in a new cycle; the promotion row is reused so a
  task stays linked and follows the new result.

### Built beyond F1-F2 (F5 and F6)

- **Purchases**: `featured_items` gained a purchase status and details (see
  `contracts/purchases.ts`). Moving a status stamps its date and moving back clears
  later dates. A decision's winner makes its products `chosen`; a changed winner puts
  un-ordered products back to `considering`, and never undoes an order. The
  Purchases page and `GET /api/projects/:id/purchases` derive the order-by date as
  task start minus lead time (earliest task when an idea is on several). Purchase
  fields are private: the public showcase serves products through an explicit
  field list, and a test pins that.
- **Budget health**: `buildBudgetSummary` was extracted so the budget screen and the
  new `GET /api/projects/:id/budget-health` cannot disagree. `computeBudgetHealth` is
  pure (variance, drift needing 3+ compared lines with a 5% tolerance, top three
  overages by amount, contingency as a share of the estimate drawn down by
  overages). The contingency lives on `projects.contingency_percent`, validated 0-100
  in the project PATCH, and never appears on the public showcase.

### Built beyond F1-F2 (room uses)

A room's purpose is an ordinary decision, on purpose: same roster, rounds, privacy, cull,
shortlist, history and reopen. Differences, all small:

- `decisions.kind = "room_use"` and `decisions.room_id`; one slot ("Uses"). The evaluator
  has a "pick the top few" mode (`pickCount`, at most 5): the rating round also drops
  options averaging under 5, the shortlist keeps those above zero, and the answer can be
  fewer than the limit. With no support at all it never auto-decides.
- Options are written by the people taking part. A proposal is an idea with
  `ideas.kind = "room_use"`, linked to the room, private. Those ideas are excluded from
  the Ideas page, the item count, reconcile and every published snapshot.
- Each person sees only their own proposals until voting opens (`scrubForViewer`, applied
  to every decision response), so the first to speak does not set the answer.
- Participants are chosen by whoever adds the room (`participantUserIds`, default
  everyone) and become the frozen roster; each may propose up to `proposalsPerPerson`.
- No promotion, task or product status changes when a room is decided.

### Starting constants

Chosen by the implementer as defaults, covered by tests, not product decisions.

- `RATING_MIN=1`, `RATING_MAX=10`; stance points `-2, -1, +1, +2`.
- `CULL_SIGMA=0.5`: decline a candidate whose mean is below the slot mean minus
  0.5 standard deviations.
- `LOW_BAND_MAX=3`, `LOW_MAJORITY=0.5`: also decline a candidate if over half its
  ballots are 3 or lower.
- `CULL_MIN_RANGE=2.0`: if the slot's means span less than two points, do not cull.
- `MIN_SURVIVORS_PER_SLOT=1`, and `DECISIVE_LEAD=3.0`: never cull down to a single survivor
  unless it leads the best declined idea by at least three points; otherwise keep
  that idea too. (A one-point lead between two ideas must not end the decision
  with no shortlist vote.)
- `WINNER_MARGIN=0.10` of the scale span between the top two combinations.
- `MAX_OBJECTION_SHARE=0.20`: more than this share of Can't-live-with ballots on
  any idea in the top combination blocks a clear win.
- `SPLIT_SHARE=0.25`: an idea with at least this share of Love and this share of
  Can't-live-with is polarized, so the result is a split.
- `COMBINATION_WARN=12`: UI warning only; never a block.

### Lifecycle (state machine)

```
collecting --open--> voting(round 1, rating)
voting --close--> [cull] --all slots single--> decided (automatic)
                          \--otherwise--> voting(round 2, stance)
voting(round 2) --close--> clear --> decided (vote)
                           tie/split --> discussing
discussing --ready--> voting(round 3, stance)
voting(round 3) --close--> clear --> decided (vote)
                           otherwise --> needs_call
needs_call --winner--> decided (manual) | --drawing-board--> collecting
any non-decided state --winner--> decided (manual)
decided --reopen--> voting or collecting (as an edit; see plan)
```

Each transition is a function `(decision, round, results) -> nextState`, with
guards: only collaborators trigger manual transitions; a transition from a stale
`version` is rejected (optimistic lock), so a deadline sweep and a manual close
cannot both win.

## Services

- `decision-service.ts`: orchestrates the engine and storage. Methods: create,
  update settings (only while `collecting`), manage slots and candidates, open,
  save and submit ballots, close round, ready, force revote, restore, set winner,
  drawing board, reopen. Wraps lifecycle changes in a transaction plus
  `version` check (same idea as `withEntitlementLock`).
- `ballot-visibility.ts`: the single place that decides what a caller may see.
  While a round is open and `private_until_close` is on, the API returns only the
  caller's own ballot and the count of voters who have finished, never anyone's
  values or totals. This is enforced here, not in the client.
- `decision-scheduler.ts`: finds rounds past `closes_at` and closes them; sends
  reminders to household members who have not submitted (24 hours and 2 hours
  before the deadline, constants). Hooked to the Cloudflare scheduled handler in
  `server/worker-entry.ts` and to an interval in `server/node-entry.ts`.
  Emails reuse the existing email-template path.

## Permissions

| Action | Who |
|---|---|
| Create/edit decision, slots, candidates; open; close; ready; revote; restore; set winner; reopen; drawing board; invalidate ballots | `canAccessProject(..., write=true)`: owner, manager, collaborator |
| View decision and the open-decisions list | Anyone with project read access |
| Save/submit own ballot | A voter on the frozen roster; Viewers only if the pool is "all members" |
| Ad hoc score an idea | Any member with project read access (including Viewers) |
| See others' ballots/totals | After round close, or always if `private_until_close` is off |

All decision routes resolve the decision to its `project_id` first and check
access against that project, so a caller cannot reach another project's decision
by id. Archived projects deny writes through the existing choke point.

## API

JSON over the existing Hono app; new `server/http/routes/decisions.ts` plus
additions to `ideas.ts`. Schemas in `contracts/decisions.ts`.

**Categories and associations**

- `GET /api/projects/:projectId/categories`, `POST` (same path)
- `PATCH /api/categories/:id`, `DELETE /api/categories/:id`
- `PUT /api/ideas/:ideaId/categories` body `{categoryIds}`
- `PUT /api/ideas/:ideaId/rooms` body `{roomIds}`
- `GET /api/projects/:projectId/ideas?category=&room=&q=` extends the current list

**Ad hoc scoring** (replaces `/api/votes`)

- `PUT /api/ideas/:ideaId/score` body `{score: 1-10}`
- `DELETE /api/ideas/:ideaId/score`
- Idea list payloads return `myScore`, `scoreAverage`, `scoreCount` (this also
  fixes the control that forgets your own vote).

**Decisions**

- `GET /api/projects/:projectId/decisions?status=` (open-decisions list)
- `POST /api/projects/:projectId/decisions`
- `GET /api/decisions/:id` (slots, candidates, current round, visible results)
- `PATCH /api/decisions/:id` (only `collecting`), `DELETE /api/decisions/:id`
- `POST /api/decisions/:id/slots`, `PATCH`/`DELETE /api/decisions/:id/slots/:slotId`
- `PUT /api/decisions/:id/slots/:slotId/ideas` body `{ideaIds}`; response includes
  `alsoIn: [{ideaId, decisionId, title}]` for the non-blocking notice

**Lifecycle**

- `POST /api/decisions/:id/open`
- `POST /api/decisions/:id/rounds/current/close`
- `POST /api/decisions/:id/ready`
- `POST /api/decisions/:id/revote`
- `POST /api/decisions/:id/restore` body `{slotIdeaId}`
- `POST /api/decisions/:id/winner` body `{slotIdeaIds[], reason?}`
- `POST /api/decisions/:id/drawing-board`
- `POST /api/decisions/:id/reopen` body `{reason}`

Every lifecycle call takes the decision `version` and returns 409 on mismatch.

**Ballots**

- `GET /api/decisions/:id/ballot`: candidates grouped by slot, my values, whether
  a value was seeded, remaining strong-stance allowance
- `PUT /api/decisions/:id/ballot` body `{values:[{slotIdeaId|combinationKey, value}]}`
  (autosave, partial allowed)
- `POST /api/decisions/:id/ballot/submit`
- `GET /api/decisions/:id/results`: honors `ballot-visibility`

## Migration plan

Existing data matters little (there are no customers) but the steps must still be
safe and re-runnable in all three layers.

1. **Expand.** Add the new tables to `schema.ts`, `schema.sql` and the bootstrap.
   Nothing reads them yet.
2. **Backfill** (idempotent, in the bootstrap):
   - `votes` to `idea_scores`: `+1` becomes 8 and `-1` becomes 3 (a thumb is a
     coarse signal; this keeps order without pretending precision).
   - Ideas that are linked to a task and have status approved, in progress or
     completed: create one `decided` decision per idea (`outcome_mode =
     'migrated'`, one slot, the idea `won`) and a `promotions` row with a snapshot.
   - Other task-linked ideas (pending, rejected) become plain ideas; their task
     link is dropped.
3. **Switch reads and writes** in slices below; the old columns are ignored.
4. **Contract.** Drop `ideas.task_id`, `status`, `actual_cost`, `planned_date`,
   `reported_at`, then drop `votes`. SQLite/D1 supports `DROP COLUMN`; the
   bootstrap guards it with the `PRAGMA table_info` helper already in the file.
5. **Published snapshots.** `published_versions.ideas` stores idea JSON and the
   public projection (`server/services/public-projection.ts`) reads idea status and
   vote totals. Keep the public JSON shape stable: derive `status` from
   promotion and decision state, and expose `votes` as score average and count.
   Old snapshots stay readable; the projection must tolerate both shapes.

## Client impact

- `VoteButton` is replaced by a 1-10 score control showing the caller's score.
- `IdeaCard`, `IdeasPage` and `TasksPage` stop reading idea status and task link;
  "View Ideas" on a task becomes the task's promotions.
- New: categories filter, open-decisions list, decision detail, ballot screen.
- Docs: `docs-site/pages/voting-and-decisions.md` (+ `.it.md`) rewritten when
  slices ship.

## Tests

- **Engine unit tests** (`tests/server/decisions-engine.spec.ts`): cull on tight,
  spread and degenerate fields; never below one survivor; keep-two exception;
  combination counts and scores with slot weights; clear/tie/split including
  polarized ideas; pool weighting; determinism (same ballots, same result).
- **Service integration** (SQLite): full lifecycle to each end state; deadline
  sweep vs manual close race (409); frozen roster; seeded ballots and force
  revote; late ballot flag; reopen as an edit.
- **Authorization** (extend the `security-authz.spec.ts` style): Viewer cannot
  open or close; non-roster cannot ballot; cross-project ids denied; ballots and
  totals hidden while open; archived project denies writes.
- **Migration**: backfill is idempotent and handles all three states; contract
  step leaves a working database.
- **Client** (`tests/client`): score control, ballot form (caps, autosave,
  submit), visibility of results.

## Build slices

Each slice is one reviewable change that leaves the app working.

0. **Contracts + engine.** `contracts/decisions.ts`, constants, pure modules,
   engine tests. No schema, no routes.
1. **Independent ideas.** Expand tables, backfill, categories/rooms/scores API and
   client score control replacing `VoteButton`; reads switched off the old idea
   columns; projection updated.
2. **Decisions and slots.** Tables, CRUD, candidate assignment, `alsoIn`
   notice, open-decisions list, decision detail (collecting state).
3. **Rating round.** Open, roster freeze, ballots (autosave/submit), visibility,
   close, cull, auto-decide, results, minimal ballot UI.
4. **Stance rounds and endgame.** Shortlist ballot, clear/tie/split, Discuss,
   round 3, needs-call, manual pick, restore, reopen, event log.
5. **Deadlines and reminders.** Scheduler, reminder emails, late-ballot flag.
6. **Contract + cleanup.** Drop old columns and `votes`, finalize docs-site
   pages (EN and IT), remove dead code.

## Risks

- **Three dialects.** Every schema change lands in Drizzle, `schema.sql` and the
  bootstrap; a test that boots each path guards drift.
- **Combination growth.** The product of survivors per slot can explode; the
  engine reports the count and the service refuses to enumerate above a hard
  safety ceiling (for example 5,000) even though the UI only warns.
- **Concurrency.** Deadline sweeps, manual closes and late submissions can race;
  the `version` check and a transaction around transitions are required, not
  optional.
- **Privacy leaks.** Totals and per-person values must be withheld on the server
  while a round is open, including in list endpoints and published snapshots.
- **Public showcase.** Snapshots embed ideas, so anything new on an idea (scores,
  decision status) must pass through the visibility policy before it is published.
- **Scheduler on Workers.** Deadline closing needs a cron trigger on Cloudflare
  and an interval on Node; both must call the same service entry point.
