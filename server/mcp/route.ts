import type { Context, ExecutionContext, Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getEntitlements } from "../entitlements";
import { storage } from "../storage";
import { toAuthenticatedUser, type AuthVariables } from "../http/middleware/auth";
import { delegationSettings, isDelegationHeader, verifyDelegation } from "./delegation";
import { createMcpServer, toolsForDelegation } from "./server";
import type { McpRole } from "./roles";
import { authenticateToken } from "./tokens";
import { tokenStore } from "./token-store";
import { takeToken } from "./rate-limit";
import { MAX_UPLOAD_BYTES, MCP_TOOLS } from "./tools";

const REQUESTS_PER_MINUTE = Number(process.env.MCP_REQUESTS_PER_MINUTE ?? 120);
const TOUCH_EVERY_MS = 60_000;
/** A signed request can be replayed for as long as it is valid; remember its id for that long and a little more. */
const JTI_MEMORY_SECONDS = 70;

type AppContext = Context<{ Variables: AuthVariables }>;

const unauthorized = (c: AppContext, error: string, scheme = "Bearer", extra: Record<string, unknown> = {}) =>
  c.json(
    { code: "unauthorized", message: scheme === "Bearer" ? "Send a valid MCP token as 'Authorization: Bearer ...'." : "That request could not be verified.", ...extra },
    401,
    { "WWW-Authenticate": `${scheme} realm="RenoVote MCP", error="${error}"` },
  );

const rateLimited = (c: AppContext, retryAfterSeconds: number) =>
  c.json({ code: "rate_limited", message: "Too many requests. Please try again shortly." }, 429, { "Retry-After": String(retryAfterSeconds) });

/**
 * Whether a JSON-RPC body asks for a change: a tools/call of anything but a read. An unknown tool is
 * not a change (it does nothing), and a body that cannot be read as JSON-RPC is left to the transport
 * to refuse.
 */
function callsAWrite(rawBody: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return false;
  }
  const messages = Array.isArray(parsed) ? parsed : [parsed];
  return messages.some((message) => {
    const m = message as { method?: unknown; params?: { name?: unknown } } | null;
    if (m?.method !== "tools/call") return false;
    const tool = MCP_TOOLS.find((entry) => entry.name === m.params?.name);
    return Boolean(tool && tool.method !== "GET");
  });
}

/** Runs one request through a fresh MCP server and returns the transport's reply. */
async function serve(
  c: AppContext,
  app: Hono<{ Variables: AuthVariables }>,
  options: { role: McpRole; tokenId: string | null; userRow: NonNullable<Awaited<ReturnType<typeof storage.getUser>>>; source: "token" | "help-chat"; delegation?: boolean },
) {
  let executionCtx: ExecutionContext | undefined;
  try {
    executionCtx = c.executionCtx;
  } catch {
    executionCtx = undefined; // Node has none.
  }
  const server = createMcpServer({
    role: options.role,
    tokenId: options.tokenId,
    source: options.source,
    tools: options.delegation ? toolsForDelegation(options.role) : undefined,
    user: toAuthenticatedUser(options.userRow, c.req.raw.headers),
    origin: new URL(c.req.url).origin,
    fetchApp: (request) => app.fetch(request, c.env, executionCtx),
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    // The SDK's default cap is 4 MB; a file at the upload limit is a third bigger once base64-encoded.
    maxRequestBodySize: Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 256 * 1024,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(c.req.raw);
  } finally {
    await server.close();
  }
}

/**
 * POST /mcp: stateless streamable-HTTP MCP. No session id, a new server per request, JSON replies, and
 * no `initialize` needed first. Two ways in, both server to server (no Origin header):
 *
 * - `Authorization: Bearer rvmcp_...`: an API token a person made on their Profile page.
 * - `Authorization: RVHelp <payload>.<sig>`: a request the help chat signed for one user (see ./delegation.ts).
 *
 * Either way the request then runs as that user through the app's own routes (./dispatch.ts), so the
 * user's role on each project applies on top of what the token or the help profile allows.
 */
export function registerMcpRoute(app: Hono<{ Variables: AuthVariables }>) {
  // Stateless: nothing to stream and no session to end.
  app.on(["GET", "DELETE"], "/mcp", (c) => c.body(null, 405, { Allow: "POST" }));

  app.post("/mcp", async (c) => {
    if (!getEntitlements().mcpAccess) {
      return c.json({ code: "plan_limit", message: "MCP access isn't included in this plan." }, 403);
    }

    const requestUrl = new URL(c.req.url);
    // A browser page must not be able to drive this with someone's credentials. Clients
    // that aren't browsers send no Origin at all.
    const origin = c.req.header("origin");
    if (origin && origin !== requestUrl.origin) return c.json({ code: "forbidden", message: "Cross-origin requests aren't allowed." }, 403);

    const authorization = c.req.header("authorization");

    if (isDelegationHeader(authorization)) {
      const settings = delegationSettings();
      // A workspace that was not given the key (self-hosted, or not provisioned) does not know this scheme.
      if (!settings) return unauthorized(c, "invalid_token", "RVHelp");
      // The exact bytes the signature covers; the transport reads the original request afterwards.
      const rawBody = await c.req.raw.clone().arrayBuffer();
      const checked = await verifyDelegation(authorization, { ...settings, body: rawBody });
      if (!checked.ok) return unauthorized(c, "invalid_token", "RVHelp", checked.signed ? { reason: checked.reason } : {});
      const { payload } = checked;

      const limit = takeToken(`help:${payload.uid}`, REQUESTS_PER_MINUTE);
      if (!limit.allowed) return rateLimited(c, limit.retryAfterSeconds);

      const userRow = await storage.getUser(payload.uid);
      if (!userRow) return unauthorized(c, "invalid_token", "RVHelp", { reason: "unknown-user" });

      // A repeat of a signed change is refused; reads are harmless to repeat and cost nothing here.
      if (callsAWrite(new TextDecoder().decode(rawBody))) {
        const fresh = await tokenStore.rememberDelegation(payload.jti, new Date((payload.exp + JTI_MEMORY_SECONDS) * 1000));
        if (!fresh) return unauthorized(c, "invalid_token", "RVHelp", { reason: "replayed" });
      }
      return serve(c, app, { role: payload.role, tokenId: null, userRow, source: "help-chat", delegation: true });
    }

    const auth = await authenticateToken(authorization);
    if (!auth.ok) return unauthorized(c, auth.reason === "missing" ? "invalid_request" : "invalid_token");

    const limit = takeToken(`mcp:${auth.token.id}`, REQUESTS_PER_MINUTE);
    if (!limit.allowed) return rateLimited(c, limit.retryAfterSeconds);

    const row = await storage.getUser(auth.token.userId);
    if (!row) return unauthorized(c, "invalid_token");

    const lastUsed = auth.token.lastUsedAt ? new Date(auth.token.lastUsedAt as unknown as string).getTime() : 0;
    if (Date.now() - lastUsed > TOUCH_EVERY_MS) await tokenStore.touch(auth.token.id).catch(() => undefined);

    return serve(c, app, { role: auth.role, tokenId: auth.token.id, userRow: row, source: "token" });
  });
}
