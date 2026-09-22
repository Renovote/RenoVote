// Build-time stand-in for the "pg" package when bundling server/worker-entry.ts
// for Cloudflare Workers. Workers only ever runs with DATABASE_PROVIDER=d1, so
// the Postgres branch in server/db.ts is unreachable code there — but "pg"
// pulls in real Node sockets (node:net/node:tls) that don't resolve under
// Workers' nodejs_compat, so it can't be bundled for real. Aliased in via
// scripts/worker-build/build.ts; the Node/Bun build is untouched and still
// uses the real package.
export class Pool {
  constructor() {
    throw new Error(
      "pg.Pool is not available in the Cloudflare Workers build — DATABASE_PROVIDER must be d1 there.",
    );
  }
}

// drizzle-orm/node-postgres imports pg as a default export (CJS interop).
export default { Pool };
