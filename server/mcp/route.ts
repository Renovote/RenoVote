import type { ExecutionContext, Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getEntitlements } from "../entitlements";
import { storage } from "../storage";
import { toAuthenticatedUser, type AuthVariables } from "../http/middleware/auth";
import { createMcpServer } from "./server";
import { authenticateToken } from "./tokens";
import { tokenStore } from "./token-store";
import { takeToken } from "./rate-limit";
import { MAX_UPLOAD_BYTES } from "./tools";

const REQUESTS_PER_MINUTE = Number(process.env.MCP_REQUESTS_PER_MINUTE ?? 120);
const TOUCH_EVERY_MS = 60_000;

const unauthorized = (c: import("hono").Context, error: string) =>
  c.json({ code: "unauthorized", message: "Send a valid MCP token as 'Authorization: Bearer ...'." }, 401, {
    "WWW-Authenticate": `Bearer realm="RenoVote MCP", error="${error}"`,
  });

/**
 * POST /mcp: stateless streamable-HTTP MCP. No session id, a new server per request,
 * JSON replies. Authenticated by an API token, not the browser session; the request
 * then runs as the token's owner through the app's own routes (see ./dispatch.ts).
 */
export function registerMcpRoute(app: Hono<{ Variables: AuthVariables }>) {
  // Stateless: nothing to stream and no session to end.
  app.on(["GET", "DELETE"], "/mcp", (c) => c.body(null, 405, { Allow: "POST" }));

  app.post("/mcp", async (c) => {
    if (!getEntitlements().mcpAccess) {
      return c.json({ code: "plan_limit", message: "MCP access isn't included in this plan." }, 403);
    }

    const requestUrl = new URL(c.req.url);
    // A browser page must not be able to drive this with someone's token. Clients
    // that aren't browsers send no Origin at all.
    const origin = c.req.header("origin");
    if (origin && origin !== requestUrl.origin) return c.json({ code: "forbidden", message: "Cross-origin requests aren't allowed." }, 403);

    const auth = await authenticateToken(c.req.header("authorization"));
    if (!auth.ok) return unauthorized(c, auth.reason === "missing" ? "invalid_request" : "invalid_token");

    const limit = takeToken(`mcp:${auth.token.id}`, REQUESTS_PER_MINUTE);
    if (!limit.allowed) {
      return c.json({ code: "rate_limited", message: "Too many requests. Please try again shortly." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    }

    const row = await storage.getUser(auth.token.userId);
    if (!row) return unauthorized(c, "invalid_token");

    const lastUsed = auth.token.lastUsedAt ? new Date(auth.token.lastUsedAt as unknown as string).getTime() : 0;
    if (Date.now() - lastUsed > TOUCH_EVERY_MS) await tokenStore.touch(auth.token.id).catch(() => undefined);

    let executionCtx: ExecutionContext | undefined;
    try {
      executionCtx = c.executionCtx;
    } catch {
      executionCtx = undefined; // Node has none.
    }
    const server = createMcpServer({
      role: auth.role,
      tokenId: auth.token.id,
      user: toAuthenticatedUser(row, c.req.raw.headers),
      origin: requestUrl.origin,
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
  });
}
