/**
 * What a visitor to the public demo workspace may do.
 *
 * The demo has no login. A visitor is whoever their cookie says: the owner of
 * a private copy of the sample renovation ("sandbox") that they can change
 * freely, or, with no copy, the shared demo account ("shared"), which is
 * read-only. See server/services/demo-sandbox.ts.
 *
 * - Reading is always allowed.
 * - Writing is allowed in a sandbox and refused in the shared view.
 * - Some writes are refused even in a sandbox: anything that invites people,
 *   changes who belongs to a project, or sends a message. The demo is not a
 *   place to send email to an address a stranger typed.
 * - Sessions are never created or ended: sign-in, sign-up, OAuth callbacks and
 *   sign-out are refused. The one auth route left is the read of the current
 *   user, which the app makes on load.
 *
 * Pure, so tests/server/demo-policy.spec.ts can hold it against every route
 * the app registers.
 */

export type DemoViewer = "sandbox" | "shared";
export type DemoVerdict = { allowed: true } | { allowed: false; reason: "auth" | "shared-readonly" | "blocked" | "rating" };

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Routes that invite, add or remove people, or send mail. Matched on the path, any method. */
const BLOCKED_PATHS: readonly RegExp[] = [
  /^\/api\/addresses\/[^/]+\/(memberships|invitations)(\/|$)/,
  /^\/api\/projects\/[^/]+\/(members|invitations)(\/|$)/,
  /^\/api\/invitations(\/|$)/,
  /^\/api\/public\/invitations(\/|$)/,
  /^\/api\/email-templates(\/|$)/,
];

/**
 * Ratings. The shared view cannot save anything, but turning a rating away with
 * an error would punish the one thing a stranger is invited to try. These are
 * accepted and thanked, and not stored. Matched on method and path.
 */
const RATING_PATHS: ReadonlyArray<{ method: string; pattern: RegExp }> = [
  { method: "PUT", pattern: /^\/api\/ideas\/[^/]+\/score$/ },
  { method: "DELETE", pattern: /^\/api\/ideas\/[^/]+\/score$/ },
  { method: "PUT", pattern: /^\/api\/decisions\/[^/]+\/ballot$/ },
  { method: "POST", pattern: /^\/api\/decisions\/[^/]+\/ballot\/submit$/ },
];

/** The visitor's own controls for their copy. Always allowed, whoever asks. */
const DEMO_CONTROL = /^\/api\/demo(\/|$)/;

export function isAuthPath(pathname: string, authBasePath = "/api/auth"): boolean {
  return pathname === authBasePath || pathname.startsWith(`${authBasePath}/`);
}

export function demoVerdict(method: string, pathname: string, viewer: DemoViewer, authBasePath = "/api/auth"): DemoVerdict {
  const verb = method.toUpperCase();
  const reading = READ_METHODS.has(verb);

  if (isAuthPath(pathname, authBasePath)) {
    const sub = pathname.slice(authBasePath.length) || "/";
    const currentUser = sub === "/user" || sub.startsWith("/user/");
    return reading && currentUser ? { allowed: true } : { allowed: false, reason: "auth" };
  }

  if (DEMO_CONTROL.test(pathname)) return { allowed: true };
  if (reading) return { allowed: true };
  if (BLOCKED_PATHS.some((pattern) => pattern.test(pathname))) return { allowed: false, reason: "blocked" };
  if (viewer === "sandbox") return { allowed: true };
  if (RATING_PATHS.some((entry) => entry.method === verb && entry.pattern.test(pathname))) return { allowed: false, reason: "rating" };
  return { allowed: false, reason: "shared-readonly" };
}
