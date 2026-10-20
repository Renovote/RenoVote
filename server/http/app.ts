import { Hono, type MiddlewareHandler } from "hono";
import { auth } from "../auth";
import { log } from "../log";
import { canAccessProject } from "../services/project-access";
import { EntitlementLimitError } from "../entitlements";
import { requestId } from "./lib/request-id";
import { NotFoundError } from "../services/archive";
import { isDemoProfile, isSelfHost } from "../config/runtime";
import { demoAuthGuard, demoWriteGuard } from "./middleware/demo-guard";
import demoRoutes from "./routes/demo";
import seoRoutes from "./routes/seo";
import {
  AUTH_BASE_PATH,
  hydrateSession,
  isAuthBypassPath,
  type AuthVariables,
} from "./middleware/auth";
import authSessionRoutes from "./routes/auth-session";
import assetsHealthRoutes from "./routes/assets-health";
import addressesRoutes from "./routes/addresses";
import invitationsRoutes from "./routes/invitations";
import projectsRoutes from "./routes/projects";
import showcasePublicRoutes from "./routes/showcase-public";
import phasesRoutes from "./routes/phases";
import tasksRoutes from "./routes/tasks";
import ideasRoutes from "./routes/ideas";
import categoriesRoutes from "./routes/categories";
import decisionsRoutes from "./routes/decisions";
import purchasesRoutes from "./routes/purchases";
import vendorsRoutes from "./routes/vendors";
import floorplanRoutes from "./routes/floorplan";
import emailTemplatesRoutes from "./routes/email-templates";
import entitlementsRoutes from "./routes/entitlements";
import helpRoutes from "./routes/help";
import mcpTokensRoutes from "./routes/mcp-tokens";
import { registerMcpRoute } from "../mcp/route";

const TRUTHY_VALUES = new Set(["1", "true", "yes", "on"]);
const envTestMode = TRUTHY_VALUES.has((process.env.TEST_MODE ?? "").toLowerCase());

function hasUrlTestFlag(url: URL): boolean {
  const value = url.searchParams.get("testMode") ?? url.searchParams.get("test");
  if (value === null) {
    return false;
  }
  if (value === "") {
    return true;
  }
  return TRUTHY_VALUES.has(value.toLowerCase());
}

// What the public sees when a request fails. Anything thrown past a route's own
// handling can carry internals (SQL text and parameters, file paths, provider
// errors), so it is only ever logged, tagged with the request id, which the
// response also carries as `reference` so a person can quote it to support.
// The two error types below carry deliberately user-facing wording (plan
// limits, "not found"), so those messages pass through.
//
// Every error response has the same shape: { code, message, reference }. `code`
// is stable and machine-readable; `message` is for people and may change.
const PUBLIC_ERRORS: Record<number, { code: string; message: string }> = {
  400: { code: "bad_request", message: "That request couldn't be understood." },
  401: { code: "unauthorized", message: "Please sign in to continue." },
  403: { code: "forbidden", message: "You don't have access to that." },
  404: { code: "not_found", message: "We couldn't find that." },
  405: { code: "method_not_allowed", message: "That isn't supported." },
  413: { code: "payload_too_large", message: "That upload is too large." },
  429: { code: "rate_limited", message: "Too many requests. Please try again shortly." },
};
const SERVER_ERROR = { code: "server_error", message: "Something went wrong on our side. Please try again." };

export interface PublicErrorBody {
  code: string;
  message: string;
  reference: string;
}

export function publicErrorResponse(err: unknown, reference: string): { status: number; body: PublicErrorBody } {
  if (err instanceof EntitlementLimitError) {
    return { status: err.status, body: { code: "plan_limit", message: err.message, reference } };
  }
  if (err instanceof NotFoundError) {
    return { status: err.status, body: { code: "not_found", message: err.message, reference } };
  }
  const raw = (err as { status?: unknown; statusCode?: unknown } | null)?.status ?? (err as { statusCode?: unknown } | null)?.statusCode;
  const status = typeof raw === "number" && Number.isInteger(raw) && raw >= 400 && raw < 600 ? raw : 500;
  const known = status >= 500 ? SERVER_ERROR : PUBLIC_ERRORS[status] ?? { code: "request_failed", message: "That request couldn't be completed." };
  return { status, body: { ...known, reference } };
}

/** One structured line per failure, for the log pipeline; never sent to the client. */
export function logRequestError(entry: { requestId: string; method: string; path: string; status: number; error: unknown }): void {
  const { error } = entry;
  console.error(
    JSON.stringify({
      level: "error",
      event: "request_error",
      requestId: entry.requestId,
      method: entry.method,
      path: entry.path, // pathname only: query strings can carry tokens
      status: entry.status,
      error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { message: String(error) },
    }),
  );
}

type AppContext = import("hono").Context<{ Variables: AuthVariables }>;

/** Error responses are never cached, and always carry the request id as their reference. */
function errorJson(c: AppContext, status: 400 | 403 | 404 | 500, known: { code: string; message: string }) {
  c.header("Cache-Control", "no-store");
  return c.json({ ...known, reference: c.get("requestId") ?? "" } satisfies PublicErrorBody, status);
}

const STATIC_PREFIXES = ["/assets/*", "/brand/*", "/audio/*"];
const FILE_PATH = /\.[A-Za-z0-9]{1,8}$/;

export interface CreateAppOptions {
  // Runtime-specific static-file middleware (built client bundle: index.html,
  // /assets/<hash>.js, /assets/<hash>.css), tried at /assets/* BEFORE the
  // user-uploaded-content API route below. It must matter that this runs
  // first: both live under the same /assets/* URL prefix (one from a local
  // disk build on Node, one from the same R2 bucket as user uploads on
  // Workers), and the user-content route (`/assets/:key{.+}`) is a terminal
  // handler that never falls through — registered ahead of it, this always
  // wins for a client-bundle path, and calling next() on a miss correctly
  // falls through to the user-content route for real upload keys.
  staticAssets?: MiddlewareHandler<{ Variables: AuthVariables }>;
}

export function createApp(options: CreateAppOptions = {}): Hono<{ Variables: AuthVariables }> {
  const app = new Hono<{ Variables: AuthVariables }>();

  app.use("*", requestId);

  app.use("*", async (c, next) => {
    const url = new URL(c.req.url);
    if (envTestMode || hasUrlTestFlag(url)) {
      c.header("X-RenoVote-Test-Mode", "1");
    }
    await next();
  });

  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("X-Frame-Options", "SAMEORIGIN");
    if (new URL(c.req.url).protocol === "https:") {
      c.header("Strict-Transport-Security", "max-age=15552000");
    }
  });

  app.use("*", async (c, next) => {
    const start = Date.now();
    const path = new URL(c.req.url).pathname;
    await next();
    if (path.startsWith("/api")) {
      const duration = Date.now() - start;
      log(`${c.req.method} ${path} ${c.res.status} in ${duration}ms`);
    }
  });

  // The public demo has no login: refuse every auth route but the
  // current-user read before better-auth, or anything else, can handle it.
  if (isDemoProfile) app.use("*", demoAuthGuard);

  // better-auth's own Fetch-API handler, mounted directly — no Node adapter
  // needed since Hono already hands us a real Request/Headers. The "/user"
  // bypass matches server/auth.ts's setupAuth: requests to
  // `${AUTH_BASE_PATH}/user*` skip better-auth's handler and fall through to
  // the actual GET/PATCH /api/auth/user routes in ./routes/auth-session.ts.
  app.use(`${AUTH_BASE_PATH}/*`, async (c, next) => {
    const pathname = new URL(c.req.url).pathname;
    if (isAuthBypassPath(pathname)) {
      await hydrateSession(c, next);
      return;
    }
    return auth.handler(c.req.raw);
  });

  app.use("*", async (c, next) => {
    const pathname = new URL(c.req.url).pathname;
    // Only /api routes read the signed-in user. Everything else (uploaded images,
    // the client bundle, page loads) is public, and a session lookup on each of
    // those is a database round trip per request, dozens per gallery page.
    if (pathname.startsWith(AUTH_BASE_PATH) || !pathname.startsWith("/api/")) {
      await next();
      return;
    }
    await hydrateSession(c, next);
  });

  // In the demo, now that the visitor is known: writes are allowed in their
  // own copy and refused in the shared view (see config/demo-policy.ts).
  if (isDemoProfile) app.use("*", demoWriteGuard);

  // Applies to every /api/projects/:projectId(/*) route regardless of which
  // route module registers it — mirrors the single app.use(...) chain
  // Express had in server/routes.ts (which, being prefix-based, matched both
  // the bare /api/projects/:id route and every sub-path), run before any of
  // those routes. Registered against both patterns since Hono's routing
  // treats them as distinct matches.
  const projectAccessMiddleware = async (c: import("hono").Context<{ Variables: AuthVariables }>, next: () => Promise<void>) => {
    const user = c.get("user");
    if (!user) {
      return c.json({ message: "Unauthorized" }, 401);
    }
    try {
      const projectId = c.req.param("projectId") ?? "";
      const pathname = new URL(c.req.url).pathname;
      const mutating = !["GET", "HEAD"].includes(c.req.method);
      // .../unarchive is itself a write against an already-archived project
      // — without this exception it could never be called at all.
      const allowWhenArchived = pathname.endsWith("/unarchive");
      // code "forbidden" is what lets the client replace the whole page with its
      // "no access" screen; role-specific 403s elsewhere deliberately omit it.
      if (!(await canAccessProject(projectId, user.claims.sub, mutating, { allowWhenArchived }))) {
        return errorJson(c, 403, PUBLIC_ERRORS[403]);
      }
      await next();
    } catch (error) {
      // Fail closed, but as a server fault: an outage shouldn't read as "no access".
      logRequestError({ requestId: c.get("requestId") ?? "", method: c.req.method, path: new URL(c.req.url).pathname, status: 500, error });
      return errorJson(c, 500, SERVER_ERROR);
    }
  };
  app.use("/api/projects/:projectId", projectAccessMiddleware);
  app.use("/api/projects/:projectId/*", projectAccessMiddleware);

  app.route("/", authSessionRoutes);
  app.route("/", demoRoutes);
  // The text tour, llms.txt, robots.txt and sitemap.xml.
  app.route("/", seoRoutes);
  if (options.staticAssets) {
    // /assets/* is the hashed client bundle; the rest are the unhashed files in
    // client/public that need a stable URL (email logo, sounds). Without the
    // extra prefixes those fell through to the HTML app: a 200 with text/html,
    // which an <img> or <audio> can't use.
    for (const prefix of STATIC_PREFIXES) app.use(prefix, options.staticAssets);
  }
  app.route("/", assetsHealthRoutes);
  app.route("/", addressesRoutes);
  app.route("/", invitationsRoutes);
  app.route("/", projectsRoutes);
  app.route("/", showcasePublicRoutes);
  app.route("/", phasesRoutes);
  app.route("/", tasksRoutes);
  app.route("/", ideasRoutes);
  app.route("/", categoriesRoutes);
  app.route("/", decisionsRoutes);
  app.route("/", purchasesRoutes);
  app.route("/", vendorsRoutes);
  app.route("/", floorplanRoutes);
  app.route("/", entitlementsRoutes);
  app.route("/", helpRoutes);
  app.route("/", mcpTokensRoutes);
  // POST /mcp: token-authenticated, outside /api so the browser-session middleware never touches it.
  registerMcpRoute(app);
  if (isSelfHost) {
    app.route("/", emailTemplatesRoutes);
  }

  // Unknown API paths answer with JSON instead of falling through to the
  // client app's index.html (which would be a 200 HTML page for a GET).
  app.all("/api/*", (c) => errorJson(c, 404, PUBLIC_ERRORS[404]));

  // A path that names a file (has an extension) but wasn't found is a 404, not
  // the client app's index.html: the HTML fallback is for page routes only.
  // Otherwise a missing image or script "loads" as a 200 full of HTML.
  app.get("*", (c, next) => (FILE_PATH.test(c.req.path) ? errorJson(c, 404, PUBLIC_ERRORS[404]) : next()));

  app.notFound((c) => errorJson(c, 404, PUBLIC_ERRORS[404]));

  app.onError((err, c) => {
    const reference = c.get("requestId") ?? "";
    const { status, body } = publicErrorResponse(err, reference);
    // Client mistakes (4xx) are routine; only server faults are worth an error line.
    if (status >= 500) {
      logRequestError({ requestId: reference, method: c.req.method, path: new URL(c.req.url).pathname, status, error: err });
    }
    c.header("Cache-Control", "no-store");
    return c.json(body, status as 400);
  });

  return app;
}
