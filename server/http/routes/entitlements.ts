import { Hono } from "hono";
import { getEntitlements, getEntitlementUsage } from "../../entitlements";
import { acknowledgeReconciliationEvent, listReconciliationEvents } from "../../services/entitlements-reconcile";
import { verifyControlPlaneUsageToken } from "../../services/control-plane-token";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const entitlementsRoutes = new Hono<{ Variables: AuthVariables }>();

entitlementsRoutes.get("/api/entitlements/features", requireAuth, (c) => {
  const { showcaseNotes, showcasePersonalization, showcaseVideo, affiliateControl, mcpAccess } = getEntitlements();
  c.header("Cache-Control", "no-store");
  return c.json({ showcaseNotes, showcasePersonalization, showcaseVideo, affiliateControl, mcpAccess });
});

// Instance-wide (not per-user) usage vs. plan limits — lets the UI show
// customers what they're actually allowed, rather than only finding out on
// the next 403. Reachable two ways: the app's own session (its Profile page
// reads this directly), or a short-lived token the control plane signs to
// read it on the owner's behalf for its billing page — see
// verifyControlPlaneUsageToken's own comment for why the session cookie
// alone can't cover that second case.
entitlementsRoutes.get("/api/entitlements/usage", async (c) => {
  if (verifyControlPlaneUsageToken(c.req.header("authorization"))) {
    try {
      return c.json(await getEntitlementUsage());
    } catch (error) {
      console.error("Error fetching entitlement usage:", error);
      return c.json({ message: "Failed to fetch entitlement usage" }, 500);
    }
  }
  if (!c.get("user")) {
    return c.json({ message: "Unauthorized" }, 401);
  }
  try {
    return c.json(await getEntitlementUsage());
  } catch (error) {
    console.error("Error fetching entitlement usage:", error);
    return c.json({ message: "Failed to fetch entitlement usage" }, 500);
  }
});

// Unacknowledged plan-reconciliation events (a downgrade auto-archived or
// unpublished something) — what the client banner reads to explain a change
// the customer didn't make themselves.
entitlementsRoutes.get("/api/entitlements/reconciliation-events", requireAuth, async (c) => {
  try {
    return c.json(await listReconciliationEvents());
  } catch (error) {
    console.error("Error fetching reconciliation events:", error);
    return c.json({ message: "Failed to fetch reconciliation events" }, 500);
  }
});

entitlementsRoutes.post("/api/entitlements/reconciliation-events/:id/acknowledge", requireAuth, async (c) => {
  try {
    await acknowledgeReconciliationEvent(c.req.param("id"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error acknowledging reconciliation event:", error);
    return c.json({ message: "Failed to acknowledge reconciliation event" }, 500);
  }
});

export default entitlementsRoutes;
