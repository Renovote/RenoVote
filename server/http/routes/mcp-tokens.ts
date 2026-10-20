import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import { getEntitlements } from "../../entitlements";
import { MCP_ROLES } from "../../mcp/roles";
import { createToken, DEFAULT_TOKEN_DAYS, MAX_TOKEN_DAYS, publicToken, TokenLimitError } from "../../mcp/tokens";
import { tokenStore } from "../../mcp/token-store";
import { requireAuth, type AuthVariables } from "../middleware/auth";

/**
 * Where a person makes and revokes the tokens an AI client uses to reach their
 * workspace. Signed-in browser session only (a token cannot mint tokens), and only
 * on a plan that includes MCP access, which every self-hosted workspace does.
 */
const mcpTokensRoutes = new Hono<{ Variables: AuthVariables }>();

const requireMcpAccess: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  if (!getEntitlements().mcpAccess) {
    return c.json({ code: "plan_limit", message: "MCP access isn't included in your plan. Upgrade to Pro to connect AI clients." }, 403);
  }
  await next();
};

const createBody = z.object({
  name: z.string().trim().min(1).max(100),
  role: z.enum(MCP_ROLES).default("read_only"),
  // null: never expires. Otherwise a number of days.
  expiresInDays: z.union([z.null(), z.number().int().min(1).max(MAX_TOKEN_DAYS)]).default(DEFAULT_TOKEN_DAYS),
});

mcpTokensRoutes.get("/api/mcp-tokens", requireAuth, requireMcpAccess, async (c) => {
  c.header("Cache-Control", "no-store");
  const tokens = await tokenStore.listForUser(c.get("user")!.claims.sub);
  return c.json({ tokens: tokens.map(publicToken) });
});

mcpTokensRoutes.post("/api/mcp-tokens", requireAuth, requireMcpAccess, async (c) => {
  const parsed = createBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ code: "bad_request", message: "Give the token a name and a role." }, 400);
  try {
    const { token, secret } = await createToken({ userId: c.get("user")!.claims.sub, ...parsed.data });
    c.header("Cache-Control", "no-store");
    // The only time the secret is ever returned.
    return c.json({ token, secret }, 201);
  } catch (error) {
    if (error instanceof TokenLimitError) return c.json({ code: "token_limit", message: error.message }, 409);
    throw error;
  }
});

mcpTokensRoutes.delete("/api/mcp-tokens/:tokenId", requireAuth, requireMcpAccess, async (c) => {
  const revoked = await tokenStore.revoke(c.req.param("tokenId"), c.get("user")!.claims.sub);
  if (!revoked) return c.json({ code: "not_found", message: "We couldn't find that token." }, 404);
  return c.json({ success: true });
});

// What AI clients changed in this person's workspace, newest first.
mcpTokensRoutes.get("/api/mcp-tokens/activity", requireAuth, requireMcpAccess, async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({ activity: await tokenStore.recentAudit(c.get("user")!.claims.sub) });
});

export default mcpTokensRoutes;
