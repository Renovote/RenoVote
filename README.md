# RenoVote (Local Stack)

RenoVote is a renovation planning and voting tool built with a Bun runtime, a React UI, and a multi-tenant backend. This repository contains both the client (Vite + React) and server (Express-style routes on Bun) along with Docker resources for running all supporting services locally.

## Features

- Modern React 18 UI with Tailwind CSS, Radix primitives, and TanStack Query.
- Bun-powered API server sharing types with the client via `shared/`.
- Drizzle ORM with tenant-aware schemas, targeting libSQL (dev) and CockroachDB (prod).
- SeaweedFS S3 gateway for object storage with the AWS SDK.
- Docker Compose environment that supports live code reload via Bun.

## Repository Layout

- `app/` – Bun application containing client, server, shared modules, and Dockerfile.
- `sqld/` – Notes for the libSQL development database container.
- `seaweedfs/` – Docs for the SeaweedFS S3 gateway container.
- Root – `docker-compose.yml`, `template.env`, `bunfig.toml`, and this README.

## Stack Overview

| Area      | Technology                                | Notes |
|-----------|--------------------------------------------|-------|
| Runtime   | Bun                                        | Fast TypeScript runtime for API + tooling |
| Frontend  | React 18, Vite, Tailwind, Radix UI         | Hot reload & production builds via Vite |
| Server    | Express-style router on Bun’s `serve`      | Serves API and static assets |
| ORM       | Drizzle ORM + Drizzle Kit                  | Strongly typed schema & migrations |
| Database  | libSQL (`sqld`) local, CockroachDB in prod | Tenant scoping via `tenant_id` columns |
| Storage   | SeaweedFS S3 gateway                       | S3-compatible uploads/downloads |
| Auth      | BetterAuth                                 | Issues tenant-aware JWTs |

## Getting Started

### 1. Copy environment template

```bash
cp template.env .env
bun install    # optional locally to warm the cache / generate bun.lock
```

Update values for secrets, database URLs, and storage credentials as needed.

### 2. Start the stack

With Docker Compose v2 and Docker Desktop ≥ 4.19:

```bash
docker compose up --build
```

For automatic rebuilds on file change you can run:

```bash
docker compose watch
```

Services exposed:

- `http://localhost:5000` – Bun API + Vite dev server
- `http://localhost:8080` – libSQL HTTP endpoint
- `http://localhost:8333` – SeaweedFS S3 gateway
- `http://localhost:9333` – SeaweedFS master dashboard
- `SQLD_PLATFORM` env var controls the libSQL image architecture (defaults to `linux/amd64` so Apple Silicon runs under emulation; set to `linux/arm64/v8` if an ARM build becomes available).

### 3. Run commands inside the container

```bash
docker compose exec app bun run lint
docker compose exec app bun run build
docker compose exec app bun run db:migrate
docker compose exec app bun run db:seed
```

The app boots the database schema on startup and seeds demo data only when needed. Set `DB_FORCE_RESEED=true` in `.env` when you want it to wipe current data and repopulate the defaults.

### 4. Local Bun usage (optional)

If you prefer running outside Docker:

```bash
bun install
bun run dev
```

Ensure `sqld` and SeaweedFS are running locally, or adjust `.env` to target external services.

## Fixture-driven onboarding (TEST_MODE)

You can explore the RenovateHub experience without provisioning databases or storage by enabling the fixture-powered test mode.

1. Export `TEST_MODE=true` (and optionally `VITE_TEST_MODE=true` for the Vite client) before starting the server. Alternatively, append `?testMode=1` to any app URL to opt in per-session.
2. Start the stack as usual (`docker compose up --build` or `bun run dev`). The server skips database bootstrapping while test mode is active.
3. Navigate to `http://localhost:5000/login?testMode=1` and sign in with any email/password pair—the client short-circuits API calls to deterministic fixtures that hydrate addresses, projects, phases, tasks, ideas, and vendors.
4. Sample imagery is served from `/assets/...` using the entries defined in `shared/sample-assets.ts`, so the UI renders with predictable thumbnails and diagrams.

When the browser console logs `RenoVote running in TEST_MODE`, you are using the stubbed data pipeline. Remove the query parameter or unset `TEST_MODE` to return to the full backend experience.

## Environment Variables

See `template.env` for the full list. Key entries:

- `DATABASE_URL` – libSQL connection string (`libsql://sqld:8080?tls=0` in Docker, `libsql://localhost:8080?tls=0` on host).
- `DEFAULT_LIBSQL_URL` / `DATABASE_AUTH_TOKEN` – Optional fallbacks and auth token for Turso/libSQL.
- `COCKROACH_URL` – Postgres connection string for CockroachDB.
- `AUTH_JWT_SECRET` – Secure secret for BetterAuth token signing.
- `BASE_URL` – Canonical application origin used for BetterAuth callbacks, email links, and client API calls (defaults to the API origin).
- `BETTER_AUTH_BASE_PATH` – Path prefix where BetterAuth routes are mounted (defaults to `/api/auth`).
- `USER_HEADER_NAME` / `TENANT_HEADER_NAME` – Request headers that identify the current user and tenant (defaults to `X-User-ID` / `X-Tenant-ID`).
- `DEFAULT_USER_ID`, `DEFAULT_TENANT_ID`, `DEFAULT_USER_EMAIL` – Development fallbacks if headers are omitted.
- `AUTH_DEV_AUTOLOGIN` – Set to `true` if you want the legacy header-based demo login; defaults to `false` so BetterAuth handles authentication end-to-end.
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` – Credentials used to seed an admin BetterAuth account during database bootstrap.
- `DB_FORCE_RESEED` – Set to `true` to wipe demo data and reseed on next startup; otherwise the seed step is idempotent.
- `SEAWEEDFS_*` – S3 gateway endpoint and credentials.
- `VITE_PUBLIC_ASSET_BASE_URL` – Public base URL (including bucket) where seeded sample assets are served, e.g. `http://localhost:8333/public-assets`.
- `PORT` – Bun server port (default `5000`).

## Migrations

Run Drizzle migrations from the app container:

```bash
docker compose exec app bunx drizzle-kit push
```

Point `DATABASE_URL` to `libsql://sqld:8080?tls=0` for local development or to the Cockroach URL in production.

## Testing & Linting

The project currently relies on TypeScript checks and runtime integration tests. Add your preferred test runner (e.g., Vitest or Jest) and wire it into `package.json` scripts to enforce quality gates.

## License Highlights

- Bun – MIT
- Drizzle ORM & Drizzle Kit – Apache-2.0
- libSQL (`sqld`) – Apache-2.0
- CockroachDB – Business Source License 1.1 (Apache-2.0 after change date)
- SeaweedFS – Apache-2.0
- React, Vite, Tailwind, Radix, TanStack Query – MIT

Refer to the respective `LICENSE` files when upgrading dependencies.

## Roadmap

- Extend BetterAuth tenant context middleware and user management flows.
- Update storage adapters to use SeaweedFS by default.
- Harden tenancy via Drizzle helpers and Cockroach row-level security.
- Add CI workflow for linting, tests, and Docker image builds.

---

Questions or contributions? Open an issue or start a discussion in this repository. Happy renovating!
