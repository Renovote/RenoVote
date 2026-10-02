import { Hono } from "hono";
import { z } from "zod";
import { databaseAdapter } from "../../db";
import { readAsset } from "../../services/assets";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { assetToResponse } from "../lib/stream";

const serverStartedAt = new Date();

const assetsHealthRoutes = new Hono<{ Variables: AuthVariables }>();

assetsHealthRoutes.get("/api/status/health", async (c) => {
  try {
    await databaseAdapter.healthCheck();

    return c.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - serverStartedAt.getTime()) / 1000),
      checks: {
        database: { status: "ok" },
      },
    });
  } catch (error) {
    console.error("Health check failed:", error);
    const message = error instanceof Error ? error.message : "Unable to reach backing services";
    return c.json(
      {
        status: "error",
        message,
        timestamp: new Date().toISOString(),
      },
      503,
    );
  }
});

const navigationReportSchema = z.object({
  path: z.string().min(1, "Missing source path"),
  destination: z.string().min(1, "Missing intended destination").optional(),
  note: z.string().max(2000).optional(),
  email: z.string().email().optional(),
});

assetsHealthRoutes.post("/api/navigation-reports", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const payload = navigationReportSchema.parse(body);

    const user = c.get("user");
    console.info("Navigation issue reported", {
      reporterId: user?.id ?? user?.claims?.sub ?? "unknown",
      ...payload,
    });

    return c.json({ status: "received" }, 202);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ message: "Invalid report payload" }, 400);
    }
    console.error("Failed to capture navigation issue:", error);
    return c.json({ message: "Failed to capture report" }, 500);
  }
});

assetsHealthRoutes.get("/assets/:key{.+}", async (c) => {
  const key = c.req.param("key") ?? "";

  if (!key) {
    return c.body(null, 404);
  }

  try {
    const range = c.req.header("Range");
    const object = await readAsset(key, range && /^bytes=\d*-\d*$/.test(range) ? range : undefined);
    if (!object) {
      return c.body(null, 404);
    }
    return assetToResponse(object, range);
  } catch (error) {
    console.error("Error fetching object from storage:", error, { key });
    return c.body(null, 500);
  }
});

export default assetsHealthRoutes;
