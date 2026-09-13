# RenoVote (Local Stack)

RenoVote is a renovation planning and voting tool built with Bun, React, and a multi-tenant backend. Its default deployment is one application process plus one persistent data directory: SQLite/libSQL data lives in `app.db` and uploaded files live in `assets/`.

## Features

- Modern React 18 UI with Tailwind CSS, Radix primitives, and TanStack Query.
- Bun-powered API server sharing types with the client via `shared/`.
- Drizzle ORM with tenant-aware schemas, targeting libSQL (dev) and CockroachDB (prod).
- Adapter-based persistence: local disk by default, S3-compatible storage when configured.
- Optional Docker Compose environment with one app container and one persistent volume.

## Repository Layout

- `app/` – Bun application containing client, server, shared modules, and Dockerfile.
- Root – `docker-compose.yml`, `template.env`, and this README.

## Stack Overview

| Area      | Technology                                | Notes |
|-----------|--------------------------------------------|-------|
| Runtime   | Bun                                        | Fast TypeScript runtime for API + tooling |
| Frontend  | React 18, Vite, Tailwind, Radix UI         | Hot reload & production builds via Vite |
| Server    | Express-style router on Bun’s `serve`      | Serves API and static assets |
| ORM       | Drizzle ORM + Drizzle Kit                  | Strongly typed schema & migrations |
| Database  | embedded libSQL/SQLite local, Postgres/Cockroach external | Tenant scoping via `tenant_id` columns |
| Storage   | local filesystem default, S3-compatible optional | Uploads served through the app |
| Auth      | BetterAuth                                 | Issues tenant-aware JWTs |

## Getting Started

### 1. Run locally without Docker

```bash
cd app
DATA_DIR="$PWD/../data" bun install
DATA_DIR="$PWD/../data" bun run dev
```

Open `http://localhost:5000`. This creates `data/app.db` and `data/assets/`; no database or object-storage server is required.

### 2. Run as one container

The Compose configuration mounts one named volume at `/data`:

```bash
docker compose up --build
```

The application is exposed at:

- `http://localhost:5000` – Bun API + Vite dev server

### 3. Run commands inside the container

```bash
docker compose exec app bun run lint
docker compose exec app bun run build
docker compose exec app bun run db:migrate
docker compose exec app bun run db:seed
```

The app boots the database schema on startup and seeds demo data only when needed. Set `DB_FORCE_RESEED=true` in `.env` when you want it to wipe current data and repopulate the defaults.

### 3. Switch to external services

All provider selection is centralized in `server/config/runtime.ts`.

```bash
# Turso / external libSQL
DATABASE_PROVIDER=libsql
DATABASE_URL=libsql://your-database.turso.io
DATABASE_AUTH_TOKEN=...

# CockroachDB or Postgres
DATABASE_PROVIDER=postgres
DATABASE_URL=postgresql://...

# AWS S3, Cloudflare R2, MinIO, or SeaweedFS
ASSET_STORAGE_PROVIDER=s3
S3_ENDPOINT=https://... # omit for AWS S3
S3_REGION=us-east-1
S3_BUCKET=renovote-assets
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

## Fixture-driven onboarding (TEST_MODE)

You can explore the RenovateHub experience without provisioning databases or storage by enabling the fixture-powered test mode.

1. Export `TEST_MODE=true` (and optionally `VITE_TEST_MODE=true` for the Vite client) before starting the server. Alternatively, append `?testMode=1` to any app URL to opt in per-session.
2. Start the stack as usual (`docker compose up --build` or `bun run dev`). The server skips database bootstrapping while test mode is active.
3. Navigate to `http://localhost:5000/login?testMode=1` and sign in with any email/password pair—the client short-circuits API calls to deterministic fixtures that hydrate addresses, projects, phases, tasks, ideas, and vendors.
4. Sample imagery is served from `/assets/...` using the entries defined in `shared/sample-assets.ts`, so the UI renders with predictable thumbnails and diagrams.

When the browser console logs `RenoVote running in TEST_MODE`, you are using the stubbed data pipeline. Remove the query parameter or unset `TEST_MODE` to return to the full backend experience.

## Environment Variables

See `template.env` for the full list. Key entries:

- `DATA_DIR` – persistent directory; defaults to `/data`.
- `DATABASE_PROVIDER` – `libsql` (default) or `postgres` (`cockroach` is accepted as an alias).
- `DATABASE_URL` – defaults to `file:/data/app.db`.
- `DATABASE_AUTH_TOKEN` – authentication token for external Turso/libSQL.
- `AUTH_JWT_SECRET` – Secure secret for BetterAuth token signing.
- `BASE_URL` – Canonical application origin used for BetterAuth callbacks, email links, and client API calls (defaults to the API origin).
- `BETTER_AUTH_BASE_PATH` – Path prefix where BetterAuth routes are mounted (defaults to `/api/auth`).
- `USER_HEADER_NAME` / `TENANT_HEADER_NAME` – Request headers that identify the current user and tenant (defaults to `X-User-ID` / `X-Tenant-ID`).
- `DEFAULT_USER_ID`, `DEFAULT_TENANT_ID`, `DEFAULT_USER_EMAIL` – Development fallbacks if headers are omitted.
- `AUTH_DEV_AUTOLOGIN` – Set to `true` if you want the legacy header-based demo login; defaults to `false` so BetterAuth handles authentication end-to-end.
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` – set both to seed an admin BetterAuth account; the account is skipped when no password is supplied.
- `DB_FORCE_RESEED` – Set to `true` to wipe demo data and reseed on next startup; otherwise the seed step is idempotent.
- `ASSET_STORAGE_PROVIDER` – `local` (default) or `s3`.
- `ASSET_DIR` – local asset directory; defaults to `/data/assets`.
- `S3_*` – generic S3-compatible storage connection details when `ASSET_STORAGE_PROVIDER=s3`.
- `PORT` – Bun server port (default `5000`).

## Migrations

Run Drizzle migrations from the app container:

```bash
docker compose exec app bunx drizzle-kit push
```

Use the default embedded database for local development, or set `DATABASE_URL` to an external libSQL or Postgres-compatible service.

## Testing & Linting

The project currently relies on TypeScript checks and runtime integration tests. Add your preferred test runner (e.g., Vitest or Jest) and wire it into `package.json` scripts to enforce quality gates.

## License Highlights

- Bun – MIT
- Drizzle ORM & Drizzle Kit – Apache-2.0
- libSQL (`sqld`) – Apache-2.0
- CockroachDB – Business Source License 1.1 (Apache-2.0 after change date)
- React, Vite, Tailwind, Radix, TanStack Query – MIT

Refer to the respective `LICENSE` files when upgrading dependencies.

## Roadmap

- Extend BetterAuth tenant context middleware and user management flows.
- Update storage adapters to use SeaweedFS by default.
- Harden tenancy via Drizzle helpers and Cockroach row-level security.
- Add CI workflow for linting, tests, and Docker image builds.

---

Questions or contributions? Open an issue or start a discussion in this repository. Happy renovating!
