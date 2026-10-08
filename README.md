# RenoVote (Local Stack)

RenoVote is a renovation planning and voting tool built with Bun, React, and a multi-tenant backend. Its default deployment is one application process plus one persistent data directory: SQLite/libSQL data lives in `app.db` and uploaded files live in `assets/`.

## Features

- Modern React 18 UI with Tailwind CSS, Radix primitives, and TanStack Query.
- Bun-powered API server exposing client-facing contracts separately from its persistence schema.
- Drizzle ORM with tenant-aware schemas, targeting libSQL (dev) and CockroachDB (prod).
- Adapter-based persistence: local disk by default, S3-compatible storage when configured.
- Self-contained local development with no container, database, or object-storage service required.

## Repository Layout

- `client/` – React application and browser tests.
- `server/` – Bun API, provider adapters, and server-side services.
- `contracts/` – client-facing data shapes; the Drizzle schema is server-only.
- `sql/` – schema bootstrap, migrations, seed data, and static seed assets.

## Stack Overview

| Area      | Technology                                | Notes |
|-----------|--------------------------------------------|-------|
| Runtime   | Bun                                        | Fast TypeScript runtime for API + tooling |
| Frontend  | React 18, Vite, Tailwind, Radix UI         | Hot reload & production builds via Vite |
| Server    | Hono, on Bun/Node (`@hono/node-server`) or Cloudflare Workers natively | Same API router runs both deploy targets |
| ORM       | Drizzle ORM + Drizzle Kit                  | Strongly typed schema & migrations |
| Database  | embedded libSQL/SQLite local, Postgres/Cockroach external | Tenant scoping via `tenant_id` columns |
| Storage   | local filesystem default, S3-compatible optional | Uploads served through the app |
| Auth      | BetterAuth                                 | Issues tenant-aware JWTs |

## Getting Started

### Run locally

```bash
bun install
just dev
```

Open `http://localhost:5001`. This creates `data/app.db` and `data/assets/`; no database or object-storage server is required. Set `PORT` before `just dev` to use a different available port.

`just dev` (via `server/dev.ts`) runs two processes: Vite on `PORT` for the client (so you keep real HMR/React Fast Refresh), which proxies `/api` and `/assets` to the Hono API server (`server/node-entry.ts`) on an internal `API_PORT` (defaults to `PORT + 1`). This is the same Hono app used in production ([server/node-entry.ts](server/node-entry.ts)) and on Cloudflare Workers ([server/worker-entry.ts](server/worker-entry.ts)) — see [Server architecture](#server-architecture).

Sign in as `demo@example.com` with password `demo1234`. This known password is seeded automatically whenever `NODE_ENV` isn't `production` (which `just dev` always sets), so a plain `just dev` has a working login out of the box. Set `SEED_DEMO_PASSWORD` yourself to use a different password, or leave it unset in a production deployment — there it's never applied, and you should seed a real account via `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` instead. In self-hosted development, `just dev demo` also gives the separately configured local admin a sample project when that account has no projects, so an existing admin browser session can explore the demo without switching accounts.

To deliberately wipe and reseed the repository-local database, use `just dev demo clean`. Normal `just dev` and `just dev demo` commands preserve existing local data.

Demo placeholder images live in `data/assets/`, including generation materials
and scene references in `materials/` and `references/`. The seed manifest in
`sql/demo-assets.ts` uses paths relative to that directory as storage keys.
Local storage uses those files directly; other storage providers receive copies
through the asset adapter. Missing placeholders are skipped individually.
`just dev demo clean` resets the database, preserving these image files.

The app boots the database schema on startup and seeds demo data only when needed. Set `DB_FORCE_RESEED=true` in `.env` when you want it to wipe current data and repopulate the defaults.

### Switch to external services

All provider selection is centralized in `server/config/runtime.ts`.

```bash
# Turso / external libSQL
DATABASE_PROVIDER=libsql
DATABASE_URL=libsql://your-database.turso.io
DATABASE_AUTH_TOKEN=...

# CockroachDB or Postgres
DATABASE_PROVIDER=postgres
DATABASE_URL=postgresql://...

# AWS S3, Cloudflare R2, or MinIO over the S3-compatible API
ASSET_STORAGE_PROVIDER=s3
S3_ENDPOINT=https://... # omit for AWS S3
S3_REGION=us-east-1
S3_BUCKET=renovote-assets
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

## Cloudflare-native commercial runtime

The commercial SaaS (`DEPLOYMENT_MODE=commercial`) has two supported runtimes from
the same source tree: the default Node/Bun process described above (libSQL or
Postgres, local disk or S3-compatible storage), and a Cloudflare Workers runtime
using Cloudflare's own bindings instead of connection strings:

- **Database**: `DATABASE_PROVIDER=d1`. Unlike `libsql`/`postgres`, D1 has no
  `DATABASE_URL` — Cloudflare hands the database to the Worker as a binding
  (conventionally `env.DB`) at request time, not at module load. The Worker
  entrypoint must call `bindD1Database(env.DB)` (exported from `server/db.ts`)
  before any request touches `storage`; every existing `import { db } from
  "./db"` call site keeps working unchanged once that's done. D1 and libSQL
  share the same Drizzle SQLite dialect, so no schema changes are needed.
  D1 has no interactive transactions, which is why `server/storage.ts` avoids
  `db.transaction()` in favor of single atomic statements — that already
  applies uniformly to all three database providers, not just D1.
- **Asset storage**: `ASSET_STORAGE_PROVIDER=r2`. This is a dedicated R2
  bucket binding (conventionally `env.ASSETS_BUCKET`), not the S3-compatible
  path above — R2 also speaks the S3 API, so `ASSET_STORAGE_PROVIDER=s3`
  pointed at an R2 endpoint works too, but the `r2` provider is cheaper and
  avoids carrying AWS SDK credentials. The Worker entrypoint calls
  `bindR2Bucket(env.ASSETS_BUCKET)` (exported from `server/storage`) the same
  way it binds D1, before handling requests.
- **No websockets**: the app doesn't use them (the `ws` dependency is unused),
  so there's nothing to port to Durable Objects or any other Workers-native
  realtime primitive.
- **`wrangler.toml` and the binding names it declares** are generated by
  whatever deploys this app (the openstarterkit.dev tenant provisioning
  controller, in the commercial case), not committed here — `main` should
  point at `server/worker-entry.ts`, which just needs to be told which env
  keys hold the D1/R2 bindings (`env.DB`/`env.ASSETS_BUCKET` by convention).
  Two things that `wrangler.toml` must get right or config silently
  degrades instead of failing loudly:
  - `compatibility_flags` needs `nodejs_compat_populate_process_env` (or a
    `compatibility_date` of 2025-04-01 or later, which enables it by
    default) — without it, every `process.env.X` read in this codebase
    (secrets, `DEPLOYMENT_MODE`, OAuth config, all of `runtimeConfig`) can
    come back empty even though the var/secret is genuinely set in Wrangler.
  - `NODE_ENV` must be set to `production` — `server/auth.ts` throws on
    startup if `AUTH_JWT_SECRET`/`BETTER_AUTH_SECRET` is missing, but only
    when `NODE_ENV=production`; without it, a missing secret silently falls
    back to a hardcoded dev value instead of refusing to start.
- **HTTP layer**: the API is Hono (see [Server architecture](#server-architecture)),
  which runs unmodified on Workers, Node, and Bun — this is what makes one
  source tree cover both deploy targets. `sql/schema.sql` is bundled into the
  Worker as text (not read from disk) for the same reason — see
  `server/sql-bootstrap.ts`.
- **Not yet wired up**: the actual Wrangler build/deploy pipeline and asset
  serving for the Workers target (the client SPA would typically be served
  via Cloudflare's own Workers Assets, not through `server/worker-entry.ts`)
  — that's the provisioning controller's side of this integration.

### Before the first real Workers deploy

Unfinished items that need real Cloudflare access (or a product decision) to
resolve, so they couldn't be closed out from this environment:

- **Decide the OAuth role first, before provisioning any secrets.** The
  `genericOAuth` plugin config in `server/auth.ts` and `OAUTH_ISSUER_URL`
  (defaults to `https://openstarterkit.dev`) assume this app is an OAuth
  *client* delegating to an upstream provider — not the provider itself. If
  this Workers deployment is meant to *be* the central auth endpoint other
  services delegate to, that's a different role the code doesn't currently
  implement. Settling this changes what "auth config" means for the deploy,
  so it should be answered before secrets are pushed.
- Write `wrangler.toml`: `main = server/worker-entry.ts`, D1/R2 bindings
  (`DB` / `ASSETS_BUCKET` by convention — see `server/worker-entry.ts`),
  `compatibility_flags = ["nodejs_compat", "nodejs_compat_populate_process_env"]`
  (or a `compatibility_date` ≥ 2025-04-01), and `NODE_ENV = "production"` in
  `[vars]` — both flagged above as things that degrade silently if missed.
- Push real secrets via `wrangler secret put`: `AUTH_JWT_SECRET` (boot now
  fails loudly without it, see above), `OAUTH_CLIENT_ID`/`OAUTH_CLIENT_SECRET`/
  `OAUTH_TENANT_ID` if acting as an OAuth client, `SYSTEM_BACKUP_TOKEN`, and
  the Cloudflare email vars (`CLOUDFLARE_EMAIL_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_FROM`).
- Run `bootstrapDatabase()` (schema bootstrap in `server/sql-bootstrap.ts`)
  against a real D1 instance at least once before it's load-bearing — it has
  only ever been exercised against libSQL locally, not real D1.
- Wire up Workers Assets (or an equivalent static host) for the client SPA
  build, with SPA fallback routing — `server/worker-entry.ts` only serves
  the API today.

In short: a Cloudflare deploy is the same application code, pointed at
Cloudflare's own bindings instead of a connection string and a disk path — it
is intentionally not expected to support every selfhost configuration (e.g.
there's no D1-over-Postgres or R2-without-Workers combination).

## Server architecture

The API is a single [Hono](https://hono.dev) app, built once and run by three
different entrypoints:

- `server/http/app.ts` — `createApp()`, the actual router: auth, request
  logging, and every route module under `server/http/routes/*.ts` (one file
  per feature area — addresses, projects, tasks, ideas, and so on). This file
  has no Node- or Workers-specific code in it.
- `server/node-entry.ts` — boots `createApp()` with `@hono/node-server` and
  serves the built client from `dist/public`. This is what `bun run start`
  runs in production, and what `server/dev.ts` runs (unbundled, without static
  serving) as the API half of `just dev`.
- `server/worker-entry.ts` — the Cloudflare Workers `fetch` handler: binds D1
  and R2 before delegating to the same `createApp()`. See
  [Cloudflare-native commercial runtime](#cloudflare-native-commercial-runtime).

`server/http/middleware/auth.ts` and `server/http/lib/*.ts` hold the small
adapters (session/cookie handling, multipart parsing, asset streaming) that
let the route modules stay framework-agnostic business logic calling into
`storage`/`server/services/*` — the same code Express used to call, just
reached through Hono's `Context` instead of `req`/`res`.

## Fixture-driven onboarding (TEST_MODE)

You can explore the RenovateHub experience without provisioning databases or storage by enabling the fixture-powered test mode.

1. Export `TEST_MODE=true` (and optionally `VITE_TEST_MODE=true` for the Vite client) before starting the server. Alternatively, append `?testMode=1` to any app URL to opt in per-session.
2. Start the app with `bun run dev`. The server skips database bootstrapping while test mode is active.
3. Navigate to `http://localhost:5000/login?testMode=1` and sign in with any email/password pair—the client short-circuits API calls to deterministic fixtures that hydrate addresses, projects, phases, tasks, ideas, and vendors.
4. Sample imagery is served from `/assets/...` using the entries defined in `client/src/fixtures/sample-assets.ts`, so the UI renders with predictable thumbnails and diagrams.

When the browser console logs `RenoVote running in TEST_MODE`, you are using the stubbed data pipeline. Remove the query parameter or unset `TEST_MODE` to return to the full backend experience.

## Environment Variables

See `template.env` for the full list. Key entries:

- `DEPLOYMENT_MODE` – `commercial` (default, the hosted SaaS) or `selfhost`. Gates admin tooling that isn't meant for SaaS customers, such as the in-app email template editor (`/email-templates`): available only on `selfhost`, never on commercial (dev build or not).
- `PLAN_TIER` – `free` (default), `plus`, `pro`, or `business`. Each commercial customer is a tenant (one running instance), so this is that whole instance's entitlement tier, enforced against active projects, storage, collaborators, public showcases, and items per project, and it sets the default for browser-side photo compression to WebP (on for `free`, off otherwise; each person can override it in Profile > Preferences) (see `contracts/entitlements.ts`). Ignored entirely on `selfhost`, which is always unlimited. Stands in for the openstarterkit.dev entitlements server, which doesn't exist yet.
- `OAUTH_TENANT_ID`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` – set all three together to have commercial tenants sign in via openstarterkit.dev's BetterAuth instance as an OAuth provider (JIT-provisioning the local user), instead of local email/password sign-up, which is always disabled. The authorize, token and userinfo endpoints (`OAUTH_AUTHORIZATION_URL`, `OAUTH_TOKEN_URL`, `OAUTH_USERINFO_URL`) and the verify endpoint are derived from `OAUTH_ISSUER_URL` if unset. Every login is verified against `OAUTH_VERIFY_URL` — a callback to the upstream confirming the token is genuinely scoped to this tenant — rather than trusting a claim alone. None of this exists on openstarterkit.dev yet; see `server/auth.ts` and `server/services/tenant-oauth.ts` for the seam. Ignored on `selfhost`.
- `OAUTH_ISSUER_URL` – base URL of the upstream BetterAuth instance; defaults to `https://openstarterkit.dev`.
- `SYSTEM_BACKUP_TOKEN` – commercial lockout recovery: presenting this token at `POST /api/auth/backup-login` signs in as this tenant's existing owner account (`DEFAULT_USER_ID`) via BetterAuth's real sign-in path. It can never create a new user. Unset disables the endpoint (404). Treat as a sensitive secret.
- `BILLING_PORTAL_URL` – where the commercial "Billing" nav item sends people to manage their plan; defaults to `https://openstarterkit.dev/billing`.
- `DATA_DIR` – persistent directory; defaults to `/data`.
- `DATABASE_PROVIDER` – `libsql` (default), `postgres` (`cockroach` is accepted as an alias), or `d1` (Cloudflare Workers only — see [Cloudflare-native commercial runtime](#cloudflare-native-commercial-runtime)).
- `DATABASE_URL` – defaults to `file:/data/app.db`. Not used for `d1`, which is bound via `bindD1Database(env.DB)` instead.
- `DATABASE_AUTH_TOKEN` – authentication token for external Turso/libSQL.
- `DATABASE_SSL` – set `true` to use TLS for Postgres (also implied by `sslmode=` in `DATABASE_URL`). Server certificates are verified by default, which works with Neon and other publicly trusted hosts.
- `DATABASE_SSL_CA` – optional PEM CA certificate for Postgres hosts using a private CA.
- `DATABASE_SSL_REJECT_UNAUTHORIZED` – set `false` to skip certificate verification (self-signed certs only; vulnerable to MITM).
- `ASSET_STORAGE_PROVIDER` – `local` (default), `s3` (AWS S3, R2, or MinIO over the S3-compatible API), or `r2` (Cloudflare Workers only, a dedicated R2 bucket binding — see [Cloudflare-native commercial runtime](#cloudflare-native-commercial-runtime)).
- `AUTH_JWT_SECRET` – Secure secret for BetterAuth token signing.
- `BASE_URL` – Canonical application origin used for BetterAuth callbacks, email links, and client API calls (defaults to the API origin).
- `BETTER_AUTH_BASE_PATH` – Path prefix where BetterAuth routes are mounted (defaults to `/api/auth`).
- `USER_HEADER_NAME` / `TENANT_HEADER_NAME` – Request headers that identify the current user and tenant (defaults to `X-User-ID` / `X-Tenant-ID`).
- `DEFAULT_USER_ID`, `DEFAULT_TENANT_ID`, `DEFAULT_USER_EMAIL` – Development fallbacks if headers are omitted.
- `AUTH_DEV_AUTOLOGIN` – Set to `true` if you want the legacy header-based demo login; defaults to `false` so BetterAuth handles authentication end-to-end.
- `TRUST_USER_HEADER` – Set to `true` only when a trusted proxy sets/strips the user header (`X-User-ID` by default) on every request; otherwise the header is ignored. Implied by `AUTH_DEV_AUTOLOGIN=true`.
- `RENOVOTE_AFFILIATE_LOOKUP_URL` – Commercial free-plan showcases show visitors the plain product link instead of the owner's affiliate link, unless RenoVote's main site has its own affiliate link for that product. This is where that question is asked (default `https://renovote.com/api/affiliate/lookup`; `off` never asks). See [Affiliate links on the free plan](#affiliate-links-on-the-free-plan).
- `RENOVOTE_AFFILIATE_LOOKUP_TOKEN` – Optional bearer token sent with those lookups.
- `RENOVOTE_AFFILIATE_LOOKUP_TIMEOUT_MS` – How long one background lookup request may take (default `25000`; Cloudflare Workers allow about 30 seconds of background work, so keep it at or under that there).
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` – set both to seed an admin BetterAuth account; the account is skipped when no password is supplied.
- `DB_FORCE_RESEED` – Set to `true` to wipe demo data and reseed on next startup; otherwise the seed step is idempotent.
- `ASSET_STORAGE_PROVIDER` – `local` (default) or `s3`.
- `ASSET_DIR` – local asset directory; defaults to `/data/assets`.
- `S3_*` – generic S3-compatible storage connection details when `ASSET_STORAGE_PROVIDER=s3`.
- `PORT` – Bun server port (default `5000`).

## Migrations

Run Drizzle migrations from the repository root:

```bash
DATA_DIR="$PWD/data" bunx drizzle-kit push
```

Use the default embedded database for local development, or set `DATABASE_URL` to an external libSQL or Postgres-compatible service.

## Testing & Linting

```bash
bun run test
bun run build
bunx playwright install chromium # once per machine
bun run test:browser
```

Browser tests run an isolated Vite server on port 5179 with fixture data, without
writing to your local database. They check the owner routes at 320, 390, 768, and
1280 pixels and exercise navigation, workspace selection, image viewing, and the
touch/keyboard comparison slider. Screenshots are written to `test-results/`.
`bun run check` runs TypeScript separately; existing type errors are not hidden by
the build.

## Photo-first workspace

Run `just dev demo` and open `/dashboard` for the renovation journal. `/ideas`
is the image-led idea board; project statistics remain at `/overview`. Phones and
tablets use bottom navigation and a More sheet; the desktop rail starts at 1024px.
The comparison viewer lets you choose two existing photos, but does not save
before/after pairings. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) and [TODO.md](TODO.md)
for the visual rules and remaining mobile work.

## License Highlights

- Bun – MIT
- Drizzle ORM & Drizzle Kit – Apache-2.0
- libSQL – Apache-2.0
- CockroachDB – Business Source License 1.1 (Apache-2.0 after change date)
- React, Vite, Tailwind, Radix, TanStack Query – MIT
- Showcase paper-crumple recording by [Nicole Marie T](https://opengameart.org/content/paper-crumple-sfx-sound-effect) – [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Playback uses short excerpts and adjusted volume; the source recording is unchanged.

Refer to the respective `LICENSE` files when upgrading dependencies.

## Roadmap

- Extend BetterAuth tenant context middleware and user management flows.
- Harden tenancy via Drizzle helpers and Cockroach row-level security.
- Add CI workflow for linting, tests, and native Bun builds.

---

Questions or contributions? Open an issue or start a discussion in this repository. Happy renovating!

## Affiliate links on the free plan

On plans where RenoVote controls affiliate revenue (the commercial free plan), a public showcase never serves the owner's affiliate credit. Paid plans and self-hosted installs serve links as saved. For each product link:

1. The owner's saved link is **never modified**, so upgrading brings their own links back.
2. Short links from a fixed list of shorteners (`amzn.to`, `a.co`, `amzn.eu`, `amzn.asia`, `geni.us`, `bit.ly`, `tinyurl.com`) are expanded by reading the redirect's `Location` header. The destination is never requested.
3. Affiliate credit is removed: network redirect wrappers become the product page they point to, and commission parameters (`tag` on Amazon, `aff`, `irclickid`, `cjevent`, ...) are dropped.
4. The cleaned product URL is sent to RenoVote's main site, for **every** product link on the free plan, asking whether it has its own affiliate link for that product. If it does, that link is shown and the card tells visitors RenoVote may earn commissions. Otherwise the plain link is shown, with no disclosure.

**Visitors never wait for step 4**, which can take a while on the main site's side. The first visitor gets the plain link at once; the question is asked in the background, the answer is stored in the `affiliate_lookups` table, and later visitors get the partner link if there is one. Each request to the main site may take up to 25 seconds (`RENOVOTE_AFFILIATE_LOOKUP_TIMEOUT_MS`); if it needs longer it answers `pending` and is asked again. Unanswered or failed products are retried after 1 minute, 5 minutes, 15 minutes, 1 hour and 3 hours, then rest for 6 hours. "No partner link" is re-checked every 6 hours and a partner link every 24 hours (a link already found keeps being served if re-checking fails). Retries happen when a showcase with a due product is next viewed, and from a periodic sweep: every minute on Node, and on Cloudflare via a cron trigger.

**Cloudflare Workers.** Background work (`ctx.waitUntil`) lasts about 30 seconds after the response, which is why each request is capped at 25 seconds and why answers are stored in the database, not in memory. For retries that don't depend on traffic, add a cron trigger to the Worker's `wrangler.toml`, for example `[triggers]` with `crons = ["*/5 * * * *"]`; the Worker's `scheduled` handler (in `server/worker-entry.ts`) does the rest. Without one, retries happen only when someone views the showcase.

The full contract for the main site, including what to answer and when, is in [docs/affiliate-lookup-contract.md](docs/affiliate-lookup-contract.md). In short: `POST /api/affiliate/lookup` with `{ "urls": [...] }` (at most 100) returns `{ "matches": { "<url>": { "url": "<partner link>" } }, "pending": ["<url>", ...] }`. A URL in neither `matches` nor `pending` has no partner link. Only cleaned product URLs from public showcase items are sent: no user, project or showcase identifiers, and never the owner's affiliate credit.
