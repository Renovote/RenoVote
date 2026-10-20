import { Hono } from "hono";
import { isDemoProfile } from "../../config/runtime";
import { SANDBOX_LIFETIME_MS, SANDBOX_COOKIE, isSandboxUserId, resetWaitMs, sandboxCookie, sandboxCreatedAt } from "../../config/demo-sandbox-policy";
import { createSandbox, deleteSandbox } from "../../services/demo-sandbox";
import type { AuthVariables } from "../middleware/auth";

/**
 * The visitor's controls for their own copy of the demo: when it ends, and a
 * way to start over now. Only exists in the demo workspace.
 */
const demoRoutes = new Hono<{ Variables: AuthVariables }>();

function describe(userId: string | undefined) {
  const createdAt = userId ? sandboxCreatedAt(userId) : null;
  if (userId && isSandboxUserId(userId) && createdAt !== null) {
    return { mode: "sandbox" as const, expiresAt: createdAt + SANDBOX_LIFETIME_MS, lifetimeMs: SANDBOX_LIFETIME_MS, serverNow: Date.now() };
  }
  return { mode: "shared" as const, serverNow: Date.now() };
}

demoRoutes.get("/api/demo/session", (c) => {
  if (!isDemoProfile) return c.json({ message: "Not found" }, 404);
  return c.json(describe(c.get("user")?.id));
});

// The app calls this when the status read shows the visitor has no copy yet. The
// session middleware makes the copy (and sets the cookie) for exactly this request;
// someone who already has one just gets it described again, and a crawler or a hit
// cap leaves them on the shared, read-only view.
demoRoutes.post("/api/demo/start", (c) => {
  if (!isDemoProfile) return c.json({ message: "Not found" }, 404);
  return c.json(describe(c.get("user")?.id));
});

demoRoutes.post("/api/demo/reset", async (c) => {
  if (!isDemoProfile) return c.json({ message: "Not found" }, 404);
  const now = Date.now();

  // Starting over is for someone who has used their copy, not a way to make
  // copies as fast as they can be asked for (see MIN_RESET_AGE_MS).
  const current = c.get("user")?.id;
  const wait = current && isSandboxUserId(current) ? resetWaitMs(current, now) : 0;
  if (wait > 0) {
    c.header("retry-after", String(Math.ceil(wait / 1000)));
    return c.json({ message: "You only just started. Give it a few seconds first.", retryAfterMs: wait }, 429);
  }

  // Make the new copy before removing the old one, so a visitor who hits a
  // cap keeps what they have instead of being left with nothing.
  const created = await createSandbox(now);
  if (!created.ok) {
    return c.json({ message: "The demo is busy right now. Try again in a minute.", reason: created.reason }, 503);
  }
  const previous = c.get("user")?.id;
  if (previous && isSandboxUserId(previous)) await deleteSandbox(previous);

  const secure = new URL(c.req.url).protocol === "https:";
  c.header("set-cookie", sandboxCookie(created.token, created.expiresAt, now, secure), { append: true });
  return c.json(describe(created.userId));
});

export { SANDBOX_COOKIE };
export default demoRoutes;
