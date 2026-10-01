import { Hono, type MiddlewareHandler } from "hono";
import { auth } from "../auth";
import { log } from "../log";
import { canAccessProject } from "../services/project-access";
import { isSelfHost } from "../config/runtime";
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
import vendorsRoutes from "./routes/vendors";
import floorplanRoutes from "./routes/floorplan";
import emailTemplatesRoutes from "./routes/email-templates";
import entitlementsRoutes from "./routes/entitlements";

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
    if (pathname.startsWith(AUTH_BASE_PATH)) {
      await next();
      return;
    }
    await hydrateSession(c, next);
  });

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
      if (!(await canAccessProject(projectId, user.claims.sub, mutating, { allowWhenArchived }))) {
        return c.json({ message: "Project access denied" }, 403);
      }
      await next();
    } catch (error) {
      console.error(error);
      return c.json({ message: "Project access denied" }, 403);
    }
  };
  app.use("/api/projects/:projectId", projectAccessMiddleware);
  app.use("/api/projects/:projectId/*", projectAccessMiddleware);

  app.route("/", authSessionRoutes);
  if (options.staticAssets) {
    app.use("/assets/*", options.staticAssets);
  }
  app.route("/", assetsHealthRoutes);
  app.route("/", addressesRoutes);
  app.route("/", invitationsRoutes);
  app.route("/", projectsRoutes);
  app.route("/", showcasePublicRoutes);
  app.route("/", phasesRoutes);
  app.route("/", tasksRoutes);
  app.route("/", ideasRoutes);
  app.route("/", vendorsRoutes);
  app.route("/", floorplanRoutes);
  app.route("/", entitlementsRoutes);
  if (isSelfHost) {
    app.route("/", emailTemplatesRoutes);
  }

  app.onError((err, c) => {
    const status = (err as any).status || (err as any).statusCode || 500;
    const message = err instanceof Error ? err.message : "Internal Server Error";
    console.error(err);
    return c.json({ message }, status);
  });

  return app;
}
