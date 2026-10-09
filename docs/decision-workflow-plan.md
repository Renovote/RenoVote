# Decision workflow: feature plan

Status: draft v7, 2026-10-08. Internal planning only (nothing in `docs/` is published).

## Why

The launch articles teach a process for renovating with other people: agree who
decides, narrow to a few comparable options, vote privately, read the result
together, handle a split, record the outcome, then buy slowly against a budget.
RenoVote today covers one small step of that (a thumbs up/down total on an
idea). We want the product to be the process, not a place to store links.

There are no customers yet, so we can change the model instead of patching it.
The articles are the concept reference: the result categories (clear winner,
close tie, split), private-first voting, rating to show strength of feeling,
comparable options, a recorded outcome, and a human conversation when the vote
does not settle it. Numeric thresholds are implementation defaults, not product
decisions.

## Where we are

- `ideas` are meant to be independent but are coupled to other things: a direct
  `task_id`, a single `status` (Approved/Rejected closes voting), `actual_cost`
  and `planned_date`. Vendors are already a clean many-to-many (`idea_vendors`).
  Products hang off an idea as `featured_items`.
- `votes`: one row per member per idea, `value` +1/-1, summed for display. Any
  project member (including Viewer) can vote; showcase visitors cannot.
- Voting closes only by setting the idea to Approved/Rejected.
- `ideas.task_id` is `ON DELETE CASCADE`: deleting a task deletes its ideas.
- No grouping of options, no eligibility rules, no private voting, no outcome
  record, no purchase lifecycle, no contingency.

## The core model

```
Idea  (independent record: title, media, products, price, ad hoc scores 1-10)
   |
   |  associated by link records (many-to-many, none required):
   |    - Category   (search + grouping)
   |    - Room       (where it applies)
   |    - Decision slot (candidate in a vote)
   |    - Task       (only through a promotion)
   |    - Vendor     (already exists)
   v
Decision  (the promotion + audit record)
   |- Slot A: Trim colour       <- ideas from anywhere
   |- Slot B: Cabinet colour    <- ideas from anywhere
   |- Slot C: Countertop colour <- ideas from anywhere
   '- Winner = best COMBINATION (one idea per slot), by combined score
          |
          | promoted to (optional link, never a dependency)
          v
Task(s)  ->  purchase  ->  budget
```

Five rules define the model:

0. **An idea is an independent thing.** It exists on its own and carries only its
   own facts (title, description, media, products and prices, who created it,
   ad hoc scores). Everything it relates to is an *association* stored as its
   own link record, so an idea can be in many categories, rooms, decisions and
   tasks at once, and removing any association never touches the idea. This
   replaces the idea's direct `task_id`, its single `status` and its own
   `actual_cost` (see next section).
1. **A decision picks from ideas; a task never requires a decision.** Tasks can
   exist with no idea and no decision (plain work like "demo the wall"). Ideas
   reach a task only through a decision, and that link is optional and
   non-owning (see "Relationships and orphans").
2. **Categories bucket ideas** (an idea can have several) for search, filtering and grouping. They do not
   restrict a decision: one decision can pull ideas from any category, room or
   phase.
3. **Scoring is separate from deciding.** Anyone can score an idea 1-10 casually
   at creation or later. A *decision* is the formal act that collects ballots
   from a defined set of voters and produces a result and a record.
4. **A decision can be composite.** "What colour palette for the kitchen?" has
   several slots (trim, cabinets, countertop). People vote on the individual
   ideas in each slot; the decision is won by the *combination* with the best
   combined score.

## Idea scoring vs decision ballots

| | Ad hoc idea score | Decision ballot |
|---|---|---|
| When | Any time, at creation or later | While a decision round is open |
| Who | Any member who can see the idea | Voters eligible for that decision |
| Scale | 1-10 | 1-10 in rating rounds, four stances in later rounds |
| Purpose | Signal, sorting, "what is the household leaning to" | Produces the result and the record |
| Counts toward winner | Seeds round 1 (see below) | Yes |
| Private | Visible | Hidden until the round closes |

**Ad hoc scores count.** When a decision opens, each voter's existing 1-10
score for an idea in that decision is copied in as their starting round 1 ballot
for that idea. They can change it during the round. The copy is independent: the
ballot belongs to this decision's link to the idea, so editing it never changes
the idea's ad hoc score, and the same idea in another decision gets its own
ballot from its own copy. A collaborator can **force a fresh revote**, which
discards the seeded ballots so every voter starts blank. Because ad hoc scores
are visible to everyone, a seeded ballot is not private; setup warns about this
when "private until close" is on.

Opening a decision **prompts the voters** (in-app task plus email using the
existing invitation/email-template path) so the vote is elicited, not hoped for.

## Ideas are independent; state lives on the association

Anything that is "about the idea in a context" lives on the link, not the idea.

| Today on `ideas` | Moves to | Why |
|---|---|---|
| `task_id` | `promotions` link (decision slot, idea, task nullable) | An idea can serve several tasks and needs none |
| `status` (pending / approved / rejected / in progress / completed) | Per decision: candidate / declined / won; plus a simple idea state (active / archived) | An idea can win one decision and be declined in another |
| `actual_cost` | Purchase record (F5) | Cost belongs to buying the thing, not the idea |
| `planned_date`, `reported_at` | Task / purchase | Timeline belongs to the work |
| rooms, categories | `idea_rooms`, `idea_categories` | Many-to-many, optional |

New link tables, each removing only the link when either side is deleted:
`idea_categories`, `idea_rooms`, `decision_slot_ideas`, `promotions`. The
existing `idea_vendors` is the pattern to follow. Ad hoc scores stay on the
idea (one per member). An idea is created and usable with zero associations.

## Composite decisions (slots and combinations)

A decision has one or more **slots**. A simple decision ("which tile?") has one
slot. A palette decision has several. Each slot has its own candidate ideas,
which may come from different categories and rooms. The same idea can be a
candidate in more than one decision.

- Voters rate individual ideas inside each slot.
- A **combination** is one surviving idea from every slot. Its **combined score**
  is the mean of its ideas' scores (all slots weighted equally by default;
  per-slot weights are a later option).
- The winner is the top combination, not the top idea per slot independently.
  This is what lets a decision hold things "that pull together".
- Combinations are computed from survivors only, so the number stays small even
  with several slots.
- **Linked ideas (later):** an idea can declare it pairs with, requires or
  excludes another (this cabinet colour requires that trim). Invalid
  combinations are dropped before scoring. v1 stores no links; the combination
  step is the seam where they plug in.

## Decision lifecycle and rounds

A decision runs a sequence of **rounds**. Each round has a method, a voter set,
a result and an automatic action. Everything is recorded.

```
Collecting  (assign ideas to slots, set voters, nothing counted yet)
    |  a collaborator opens the vote
    v
Round 1: Rating (1-10 per idea)
    |  all eligible ballots in (or deadline / early close)
    v
Auto-cull per slot: decline the worst performers
    |
    +-- every slot has exactly 1 idea left ---------> DECIDED (auto winner)
    |
    +-- some slot still has 2+ left
          v
      Round 2: Shortlist ballot on the remaining ideas
          |
          +-- clear winning combination -------------> DECIDED
          |
          +-- no clear winner
                v
            DISCUSS  ("Sit down and go over it", then someone clicks Ready)
                v
            Round 3: Shortlist ballot among the remaining
                |
                +-- clear winning combination -------> DECIDED
                |
                +-- still none
                      v
                  DEAD END: "Back to the drawing board"
                  (reopen to Collecting with new ideas) or MANUAL PICK
```

A collaborator can **manually pick** a winner (any surviving or declined
combination) at any point after the vote opens, and can edit a decided outcome
later.

### Round 1: rating

Each voter rates every assigned idea 1-10 (skipping is allowed; unrated is no
ballot for that idea, not a 0). Totals and per-person ratings stay hidden until
the round closes. A round closes when every eligible voter has submitted, when
the deadline passes, or when a collaborator closes it early.

### Auto-cull

Applied once per slot at the end of round 1. It is deterministic: the same
ballots always produce the same result. It follows the articles' idea that
ratings reveal strength of feeling: drop options that clearly lag, keep the ones
that are close or contested.

- Score per idea = mean rating.
- Decline an idea that is clearly below the rest of its slot, or that most
  voters scored in the bottom band.
- Always keep at least one survivor per slot, and keep two or more when the
  scores are too close to separate (no cull of a tight field).
- Culled ideas are marked **declined by the decision**, not deleted. They stay on
  the record and a collaborator can restore them.

The exact cut-offs are named constants chosen at implementation time and
covered by unit tests. They are not a product question.

If every slot is down to one idea, that combination wins immediately and is
flagged **automatic** on the record.

### Rounds 2 and 3: the shortlist ballot

Swipe cards were considered and rejected: they judge one option at a time, but
the articles' core advice is to compare like with like, and a palette is judged
as a set. Swipe also hides context, is awkward when several people sit around
one screen, and is an accessibility burden. Rounds 2 and 3 instead show the
survivors **side by side** (grouped by slot) with the same comparable facts for
each: photo, price, size, finish, link.

Each voter gives every surviving idea a stance:

| Stance | Meaning | Points |
|---|---|---|
| Love it | My pick here | +2 |
| Fine | I can live with it | +1 |
| Rather not | Would prefer another | -1 |
| Can't live with it | A real objection | -2 |

- The engine only sees the four point values, so the presentation can change
  without touching the rules.
- This is the articles' "an option nobody loved but everybody accepted can be the
  best compromise" and "acceptable to everyone" in one ballot.
- **Strong stances are unlimited by default.** The person requesting the
  decision can cap Love and Can't-live-with separately (for example one Love
  and two Can't-live-with), and choose whether the cap applies to the whole
  decision or to each slot. A cap is spent across rounds 2 and 3.
- No stance until chosen; a blank is not counted as Fine.
- Order within a slot is randomized per voter to avoid first-position bias.
- Slots with a single survivor need no ballot; they are shown as already fixed.
- On small screens the same ballot can step through one slot at a time. That is
  a layout choice, not a gesture-based interaction.
- Full keyboard and screen-reader support; no motion required.

### Clear winner (the articles' three outcomes)

Computed on combined scores from the latest shortlist ballot:

- **Clear winner:** the top combination leads the runner-up decisively and has
  no strong objection (Can't-live-with) against any of its ideas beyond the allowed
  amount. Decide and move on.
- **Close tie:** two combinations are level. Goes to Discuss.
- **Split:** voters strongly prefer different ideas (many Love and many
  Can't-live-with on the same idea). Goes to Discuss; a majority count is not enough.

Thresholds are implementation constants with tests, as above.

### Discuss and dead end

- **Discuss** is a deliberate pause: the app says there is no clear winner and
  to sit down together. It shows the now-revealed per-person results and the
  contested ideas. Someone clicks **Ready** to start the next round.
- **Dead end** after round 3: the decision waits for a collaborator's final call,
  either *Back to the drawing board* (return to Collecting; earlier rounds stay in
  the record) or *Pick a winner manually*.

## Decision request settings

The collaborator who requests a decision chooses its rules at setup. Everything
has a default, so a quick decision needs no configuration, and the chosen
settings are stored on the decision and shown on its record.

| Setting | Options | Default |
|---|---|---|
| Voter pools | Household members (contributors only / all members), invited guests, RenoVote accounts, anonymous | Household, all members |
| Pool weights | Equal / weighted per pool | Equal |
| Ballot target | Ideas (the full option set, each rated) / Combinations (rate whole sets) | Ideas |
| Strong-stance cap | Love and Can't-live-with: unlimited or a number each, per decision or per slot | Unlimited |
| Private until close | On / off | On |
| Seed from ad hoc scores | On / off (force fresh revote) | On |
| Deadline | None / date and time | None |
| At the deadline | Auto-close the round (default) / flag overdue only | Auto-close |
| Late ballots | Accept and mark as late / refuse | Accept and mark |
| Keep polling after decision | On / off | Off |
| Promotion | One task per decision / one task per slot | One task per decision |
| Slots | One or more, each with its candidate ideas | One slot |

**Ballot target.** *Ideas* is the default: every candidate idea in every slot is
rated individually and combinations are computed from those scores.
*Combinations* is for decisions that are judged as a set, like a palette: the
decision enumerates the combinations of candidate ideas and voters rate each
set side by side, so the result reflects how the pieces look together. Because
the number of combinations grows quickly, the setup screen shows the count and
warns when it gets large (it never blocks); the requester can drop candidates or
use Ideas for round 1 and switch to Combinations for the shortlist round. In both modes the same rounds, cull,
winner rules and record apply.

## Who can vote, and who can override

Voting and authority are separate.

**Voter pools**, configured per decision (project default available). Results
and the record always label each pool clearly and show them separately as well
as combined:

| Pool | Who | Identity | Blocks a round? |
|---|---|---|---|
| Household | Project members by role: contributors only, or all members (adds Viewers) | Local user | Yes, until they vote |
| Tenant guests | People a collaborator invited by name for this decision | Tenant-scoped token (emailed invitation) | Yes, they were asked by name |
| RenoVote accounts | Anyone with a RenoVote account, even one not valid for this tenant. Only when the decision is made public | Identity-only upstream token | No |
| Anonymous | Anyone with the link, behind a captcha. Only when the decision is made public | No token; one ballot per device, rate limited | No |

By default a decision is **tenant-only**: the only voters are household members
and tenant guests, and both hold tenant-scoped credentials. Making a decision
**public** opens it to RenoVote account holders and, as a separate switch, to
anonymous voters. Both are off until the requester turns them on.

The same round, cull and winner logic applies to every pool. If a pool is open,
its ballots count toward the winner, including anonymous ballots. Combined
results use equal weight per ballot by default; the requester can weight pools so a
crowd cannot outvote the people living in the house.

### Anonymous voting protection

The captcha applies **only to anonymous voters**. Everyone else is signed in
(member, tenant guest or RenoVote account), so there is no friction concern and
a visible challenge is acceptable when a provider needs one.

The provider is a runtime setting, not a code choice, so it follows the
deployment. A small `CaptchaProvider` interface (issue challenge, verify
solution) sits behind the ballot route, and configuration lives in
`server/config/runtime.ts` like other settings:

| `CAPTCHA_PROVIDER` | For | Notes |
|---|---|---|
| `altcha` (default) | Self-hosters and any non-Cloudflare host | Free, open-source proof of work bundled in the app as an npm package. No outside calls, no cookies, no tracking. Needs only a server-side secret for signing challenges. |
| `turnstile` | Our Cloudflare-hosted deployments | Free managed check. Site key and secret supplied through the deployment's bindings; the server verifies tokens against Cloudflare. |
| `none` | Anyone who does not want anonymous voting | Anonymous voting is not offered at all. |

Other providers (for example hCaptcha) can be added as further adapters without
touching voting code. If the chosen provider is missing its keys or fails to
verify, the check **fails closed**: the anonymous option is hidden and ballot
requests are rejected. The bundled default means a self-hosted install works
with no third-party account.

Limits that apply whichever provider is used (named constants):

- A challenge or token is single-use and short-lived (replays rejected).
- One anonymous ballot per device per decision round; a new ballot replaces the
  device's earlier one rather than adding to it.
- Challenge requests limited per IP (for example 10 a minute); anonymous ballots
  per IP per decision limited (for example 30 an hour).
- Every anonymous ballot stores its device hash, coarse IP, user agent and the
  provider that verified it, so a collaborator can invalidate a batch (by device
  or IP) and the result is recomputed with an override-log entry.
- Anonymous results are always shown separately, so a suspicious spike is
  visible. Pool weights are the lever if it ever needs damping.

### Voter identity and the upstream account

Today every signed-in user is a local `users` row, and sign-in is only accepted
if the upstream identity provider confirms the token was issued for **this**
tenant (`server/services/tenant-oauth.ts` fails closed otherwise). That check
stays exactly as strict for members.

Two credentials, matching the pools:

- **Tenant guests (default).** A guest is a tenant-scoped participant: the
  upstream verify endpoint issues or accepts a token scoped to this tenant for
  an invited email. It never becomes a `users` row with a project role. This is
  all a tenant-only decision needs.
- **RenoVote accounts (public decisions only).** An identity-only **participant
  token** with a `vote` scope, issued to a RenoVote account that has no access to
  this tenant. The tenant verifies it through a second upstream check that
  returns `identityOnly: true` and a stable subject id, never through the member
  path.
- **Anonymous.** No token at all, only a captcha and device limiting.

Rules for all non-member voters:

- They may call only the ballot endpoints, only for decisions whose pools include
  them. Every other route keeps requiring a member.
- Ballots point at a **voter identity** record instead of a user:
  `(kind: member | guest | account | anonymous, user nullable, upstream subject
  nullable, display name, device hash nullable)`. Today `votes.user_id` is a
  foreign key to users, which cannot represent guests or participants.
- **Capture everything we can, decide what to show later.** For each ballot we
  store the display name, upstream subject, email where there is one, device
  hash, user agent, coarse IP, pool, timestamps and whether it was late. Owners
  see display name and pool label to start with. Voter metadata is kept indefinitely. What is exposed to owners is decided
  later, and the privacy policy must describe what is collected. A legal erasure
  request is still honored by anonymizing the voter identity while keeping the
  ballot totals.
- Needs work upstream in RenoVote SaaS: tenant-scoped guest tokens, the
  participant token, the identity-only verify response, and revocation. The
  verify endpoint the tenant calls is documented in the code as not yet built, so
  this joins that effort.

## Closing a round, late ballots and ongoing polling

**When a round closes.** A round closes when every *blocking* voter has
submitted (the household and named guests, per the pool table), or when the
deadline passes, or when a collaborator closes it early. Open-link voters
(RenoVote accounts, anonymous) never block a round.

**Reminders.** Before a deadline, email goes to everyone we can reach: members,
named guests and RenoVote accounts who have an email on file. Anonymous voters
cannot be reminded. Reminders stop once someone has voted.

**At the deadline** the app attempts to close the round with the ballots in, then
runs the cull and winner rules as normal, so a missing voter cannot stall the
project. The setup option "flag overdue only" leaves the round open instead.

**Late ballots.** If late ballots are accepted, a ballot cast after a round has
closed is stored and clearly **marked late**. Late ballots **never count** toward
the official result, which is fixed when the round closes. The record always
shows two totals side by side: the official result and **"with late ballots"**.
Nothing changes the decision automatically; a collaborator who wants the late
view to stand can change the outcome through the normal override, which is
logged.

**Rounds and the final close.** A decision has at most three rounds. If round 3
has no clear winner, the decision stays open until a collaborator makes the
final call: pick a winner manually, or go back to the drawing board. There is no
automatic fourth round, and a decision never closes itself with no winner.

**Ongoing polling after a decision.** Optionally the decided option stays open
for a lightweight, continuing poll ("still happy with this?") using the same four
stances, from the same pools that were eligible. These are stored as a time
series, never change the recorded decision, and appear as a trend on the
decision card. It is a way to see how people feel over time, for example
after installation. Prompts follow a fixed backoff measured from the decision: immediately, then at
24 hours, 72 hours, 1 week and 2 weeks, then they stop. The requester can stop
them sooner, and a collaborator can start another poll later by hand.

## Relationships and orphans

The decision-to-task link is **optionally relational, not dependent**. Neither
side owns the other.

- A **promotion** row links a decided slot to its winning idea and, optionally,
  to a task: `(decision, slot, idea, task nullable)`. Several slots can point at
  the same task or at different ones. Tasks without promotions remain normal.
- The promotion keeps a **snapshot** (idea name, product, price, image) taken at
  promotion time, so the record and the task estimate still read correctly if
  the source changes or disappears.
- **All foreign keys on this chain are `SET NULL`, never `CASCADE`.** Deleting a
  task clears the promotion's task link and keeps the decision card. Deleting
  an idea or a decision never deletes a task. This requires changing today's
  `ideas.task_id ON DELETE CASCADE` (deleting a task currently deletes its
  ideas) as part of F1.
- **Reopening a decision whose task is ongoing is treated as an edit**, not a
  teardown. Changing the winner updates the promotion in place and edits the
  task's linked estimate and product, with an entry in the decision's override
  log. Nothing is deleted and nothing is orphaned.
- The only destructive case is **deletion** (of the task, idea or decision). It
  detaches the link, keeps the snapshot, and marks the other side "source
  removed" instead of removing it.
- Guard rails: if a purchase for the old winner is already ordered or
  delivered (F5), the edit asks for confirmation and keeps the purchase record
  as history; a completed task is not changed without an explicit choice.

## Decision record (the promotion)

The decision is the audit record and the visual card for posterity:

- Chosen combination (each slot's idea with product, link, price, image),
  decided at, decided by (a person, or "automatic").
- Every round: method, voters and pools, ballots, totals, which ideas were
  declined and why.
- Override and reopen log: who changed what, when, and an optional reason.
- The card shows the winning set, total price, date and a compact result
  summary.

## Features

### F1. Categories, ideas and decisions (core)

- Project-level categories; each idea has one category (optionally room-scoped).
  Search and filter by category, room and phase.
- Make ideas independent: add `idea_categories`, `idea_rooms`,
  `decision_slot_ideas`, `promotions`; move task link, status and cost off the
  idea (table above). Remove `ideas.task_id` and its cascade. Migrate existing
  task-linked ideas into already-decided decisions marked as migrated.
- Ad hoc scoring 1-10 on ideas, at creation and later by any member.
- Decision entity with slots, assigning ideas to slots from any category,
  lifecycle and rounds state, due date, open-decisions view. Adding an idea to a
  decision shows a non-blocking notice if another open decision already contains
  it.

### F2. Voting engine

- Voter pools and eligibility rules (roles, guests, anonymous; rule list ready
  for rooms and categories).
- Round runner: rating round, per-slot cull, combination scoring, shortlist rounds,
  clear-winner / tie / split classification, Discuss and dead end, manual pick.
- Hidden-until-close ballots, per-person reveal, pool breakdown.
- Own-vote display fix (the current control forgets your vote on reload).
- Deadline, early close, reminders to voters who have not voted.

### F3. Decision card, record and promotion

Audit record, card UI, promotion to task(s) with price carry-over, override log,
reopen-as-edit behavior, snapshot-based orphan safety.

### F4. Shortlist ballot UI

Side-by-side comparison with the four stances, per-slot grouping, a one-slot-
at-a-time layout on phones, full keyboard and screen-reader support. Works for
members, guests and public visitors.

### F5. Purchase tracking

Chosen -> ordered -> delivered -> installed; lead time and order-by date;
dimensions, finish and material on products; receipts, warranty, return policy,
batch notes.

### F6. Budget intelligence

Project contingency as its own line; variance per line and total; biggest
overage and drift pattern; committed vs uncommitted driven by purchase status.

### F7. Planning templates and records

Starter templates that seed rooms, phases, tasks, categories and decisions in
the order the articles recommend; checklist as a live view over decisions and
tasks; "behind the wall" photos; floorplan lighting markers.

### F8. Guest and account participation

Named guest invitations (emailed link), RenoVote-account participants via the
upstream participant token and voter identities, and a captcha-protected
anonymous option (off by default) with device limiting and ballot invalidation.
Same engine as F2. Includes late-ballot handling, deadline reminders and the
post-decision polling stream.

### Later

Linked ideas (pairs with / requires / excludes), per-slot weights, voter
exclusion rules by room or category.

## Principles

- All rules are enforced server-side (eligibility, hidden ballots, stance limits,
  who can override). Tenant and user ids come from the session, not the browser.
- Cull, combination and winner rules are pure functions with fixed constants and
  unit tests; the round runner is a service that routes call, per AGENTS.md.
- Results are computed from stored ballots; store a snapshot only when a round
  closes, so the record cannot drift.
- Migrations in `sql/`, contracts in `contracts/`, focused tests for every rule,
  docs-site pages updated when behavior ships.

## Suggested order

1. F1 + F2 (categories, slots, rating round, per-slot cull, combination score,
   manual pick) with a minimal decision card.
2. F4 shortlist ballot UI and rounds 2-3, Discuss and dead end.
3. F3 promotion, snapshots, reopen-as-edit, cascade fix.
4. F5 purchase tracking, then F6 budget.
5. F7 templates and records.
6. F8 guests and public voting.

## Decided

- Ideas are rated 1-10; cull and winner thresholds are implementation constants.
- Strong stances (Love, Can't-live-with) are unlimited unless the requester sets
  a cap, per decision or per slot.
- Ballot target is chosen when the decision is requested: Ideas by default,
  Combinations as an option for the shortlist rounds (round 1 always rates
  ideas). No hard cap on combinations in the product; setup warns, and the engine
  only refuses past a 5,000 safety ceiling.
- Ideas are independent and carry only an active / archived state. Win, decline
  and promotion state live on decision and promotion links.
- One task per decision by default; the requester can split to one per slot.
- Decisions are tenant-only by default (household plus tenant guests). Making one
  public opens it to RenoVote account holders (identity-only token) and,
  separately, anonymous voters (no token, captcha). Both are off by default.
- Pools are weighted equally by default and always labelled and shown separately.
  Ballots from any open pool, including anonymous, count toward the winner.
- Voter metadata is captured as fully as possible and kept forever; what owners
  see is decided later. They see display name and pool label to start. No
  pseudonyms.
- Captcha applies to anonymous voters only. Provider is a runtime setting:
  bundled ALTCHA by default (works anywhere), Turnstile on our Cloudflare
  deployments, or `none` to disable anonymous voting. Fails closed. Per-device
  and per-IP limits apply to all providers.
- Ad hoc scores seed round 1 as an independent copy; a collaborator can force a
  fresh revote.
- The same idea can be in several decisions with independent ballots and
  promotion links. Adding it to a second open decision shows an informational,
  non-blocking notice.
- A deadline auto-closes the round after email reminders. Late ballots are
  accepted and marked late; they never count, and the record always shows an
  official total and a "with late ballots" total.
- At most three rounds, then a collaborator must make the final call.
- A round closes when all blocking voters have voted or the deadline hits.
  Open-link voters never block.
- Optional post-decision polling prompts immediately, then at 24h, 72h, 1 week
  and 2 weeks, then stops.

## Open questions

None. Voter metadata is kept forever, participants vote under their account name
(no pseudonyms), and anonymous voting uses a configurable captcha (ALTCHA bundled by default,
Turnstile on Cloudflare).
