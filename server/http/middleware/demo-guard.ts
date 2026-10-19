import type { MiddlewareHandler } from "hono";
import { AUTH_BASE_PATH } from "./auth";
import { demoVerdict, isAuthPath, type DemoViewer } from "../../config/demo-policy";
import { isSandboxUserId } from "../../config/demo-sandbox-policy";

const MESSAGES = {
  auth: "Sign-in is turned off in the demo: you are already in.",
  "shared-readonly": "This is the shared, read-only view of the demo. Reset your copy to make changes of your own.",
  blocked: "Inviting people, changing members and sending email are turned off in the demo.",
} as const;

export const DEMO_RATING_THANKS = "Thanks for the rating. This is a demo, so it won't be updated.";

function refuse(c: Parameters<MiddlewareHandler>[0], reason: keyof typeof MESSAGES) {
  return c.json({ message: MESSAGES[reason], demo: true, code: `demo_${reason.replace("-", "_")}` }, 403);
}

/**
 * Ahead of better-auth's own handler: a demo has no sessions to create or end,
 * so every auth route but the current-user read is refused before it is handled.
 */
export const demoAuthGuard: MiddlewareHandler = async (c, next) => {
  const { pathname } = new URL(c.req.url);
  if (!isAuthPath(pathname, AUTH_BASE_PATH)) return next();
  const verdict = demoVerdict(c.req.method, pathname, "shared", AUTH_BASE_PATH);
  if (verdict.allowed) return next();
  return refuse(c, verdict.reason as keyof typeof MESSAGES);
};

/**
 * After the visitor is known: writes are allowed in a private copy and refused
 * in the shared view, minus the few that invite or email (see demoVerdict).
 */
export const demoWriteGuard: MiddlewareHandler = async (c, next) => {
  const { pathname } = new URL(c.req.url);
  const viewer: DemoViewer = isSandboxUserId((c.get("user") as { id?: string } | undefined)?.id) ? "sandbox" : "shared";
  const verdict = demoVerdict(c.req.method, pathname, viewer, AUTH_BASE_PATH);
  if (verdict.allowed) return next();
  if (verdict.reason === "rating") {
    // Accepted and thanked, not stored. The header lets the app say so out loud.
    c.header("X-Demo-Notice", "rating");
    return c.json({ message: DEMO_RATING_THANKS, demo: true, saved: false, code: "demo_rating_thanks" }, 200);
  }
  return refuse(c, verdict.reason as keyof typeof MESSAGES);
};
