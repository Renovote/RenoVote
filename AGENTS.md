# RenoVote contributor guide

## Project layout

- `client/`: React/Vite UI; routes are in `client/src/pages` and reusable UI in `client/src/components`.
- `server/`: Bun API. Routes stay thin and delegate domain work to services.
- `server/database/`: Drizzle schema and database adapters. `contracts/`: client-facing data shapes.
- `sql/`: schema bootstrap, seed data, and migrations.
- `tests/client/`: jsdom UI and fixture tests. `tests/server/`: Node/Bun integration tests.

## Working locally

Run commands from the repository root. The app is self-contained by default:

```bash
bun install
just dev
```

Use `just dev demo` only when you need the local demo login (`demo@example.com` / `demo1234`).

Before completing a code change, run the relevant checks. For broad changes:

```bash
bun run test
bun run build
```

## Architecture boundaries

- Configuration belongs in `server/config/runtime.ts`; local disk is the default.
- Business logic must use the database and asset-storage adapters. Keep database-driver, filesystem, and S3 SDK calls inside adapter or bootstrap layers.
- Keep tenant scoping and authorization on server-side paths; do not trust tenant or user identifiers supplied by the browser without server validation.
- When an asset is replaced or deleted, update metadata and backing storage together, with compensation for partial failure.

## UI and tests

- Follow the documented visual language in [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md):
  shadcn/ui new-york primitives with the SaaS Modern tokens, motion, and responsive
  behavior.
- Preserve the existing aliases: `@/` for `client/src`, `@contracts/` for client-facing contracts, and `@database/` for server persistence code.
- Add or update focused tests for changed routes, components, hooks, or API behavior.
- Do not commit runtime data, `node_modules`, build output, or secrets.
