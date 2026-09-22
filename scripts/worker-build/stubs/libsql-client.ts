// Build-time stand-in for "@libsql/client" in the Cloudflare Workers bundle
// — see pg.ts in this directory for why. DATABASE_PROVIDER is always d1 on
// Workers, so the libsql branch in server/db.ts never actually runs there.
export function createClient(): never {
  throw new Error(
    "@libsql/client is not available in the Cloudflare Workers build — DATABASE_PROVIDER must be d1 there.",
  );
}
