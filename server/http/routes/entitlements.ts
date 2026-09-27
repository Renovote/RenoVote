import { Hono } from "hono";
import { getEntitlementUsage } from "../../entitlements";
import { acknowledgeReconciliationEvent, listReconciliationEvents } from "../../services/entitlements-reconcile";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const entitlementsRoutes = new Hono<{ Variables: AuthVariables }>();

// Instance-wide (not per-user) usage vs. plan limits — lets the UI show
// customers what they're actually allowed, rather than only finding out on
// the next 403.
entitlementsRoutes.get("/api/entitlements/usage", requireAuth, async (c) => {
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
