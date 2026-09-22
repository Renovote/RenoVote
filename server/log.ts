// Deliberately dependency-free (no Vite, no Node built-ins) so anything that
// needs to log — including code shared with the Cloudflare Workers runtime,
// like server/email.ts — can import it without pulling in server/vite.ts's
// dev-server tooling, which isn't Workers-compatible.
export function log(message: string, source = "api") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}
