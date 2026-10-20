import { Hono, type MiddlewareHandler } from "hono";
import { helpUserName } from "../../../contracts/help";
import { runtimeConfig } from "../../config/runtime";
import { mintHelpToken } from "../../services/help-token";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const helpRoutes = new Hono<{ Variables: AuthVariables }>();

// Checked before authentication, so an instance with help off (every selfhost
// instance) answers 404 to everyone and exposes nothing.
const requireHelpEnabled: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  if (!runtimeConfig.help.enabled) return c.json({ message: "Not found" }, 404);
  await next();
};

// A POST because it mints something: a fresh token per request: it expires in minutes, so the client asks each time the
// panel opens and never caches it.
helpRoutes.post("/api/help/token", requireHelpEnabled, requireAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  const key = runtimeConfig.help.tenantKey;
  const tenantId = runtimeConfig.oauth.tenantId;
  // Without a tenant id there is nothing to sign: the panel still works, unverified.
  if (!key || !tenantId) return c.json({});
  const token = await mintHelpToken({
    key,
    tenantId,
    userId: user.id,
    email: user.email,
    name: helpUserName(user),
    plan: runtimeConfig.planTier,
  });
  return c.json({ token });
});

export default helpRoutes;
