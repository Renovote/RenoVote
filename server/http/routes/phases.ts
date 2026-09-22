import { Hono } from "hono";
import { storage } from "../../storage";
import { insertPhaseSchema } from "@database/schema";
import { requireAuth, type AuthVariables } from "../middleware/auth";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

const phasesRoutes = new Hono<{ Variables: AuthVariables }>();

phasesRoutes.post("/api/phases", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertPhaseSchema.parse(body);

    if (data.isPublic === undefined && data.projectId) {
      const visibilitySettings = await storage.getVisibilitySettings(data.projectId);
      if (visibilitySettings) {
        data.isPublic = visibilitySettings.defaultNewItemsPublic;
      }
    }

    const phase = await storage.createPhase(data);
    return c.json(phase);
  } catch (error) {
    console.error("Error creating phase:", error);
    return c.json({ message: "Failed to create phase" }, 400);
  }
});

phasesRoutes.patch("/api/phases/:id", requireAuth, async (c) => {
  try {
    const updateData: any = await readJsonBody(c);

    if (updateData.startDate && typeof updateData.startDate === "string") {
      updateData.startDate = updateData.startDate ? new Date(updateData.startDate) : null;
    }
    if (updateData.endDate && typeof updateData.endDate === "string") {
      updateData.endDate = updateData.endDate ? new Date(updateData.endDate) : null;
    }

    const data = insertPhaseSchema.partial().parse(updateData);
    const phase = await storage.updatePhase(c.req.param("id"), data);
    return c.json(phase);
  } catch (error) {
    console.error("Error updating phase:", error);
    return c.json({ message: "Failed to update phase" }, 400);
  }
});

phasesRoutes.delete("/api/phases/:id", requireAuth, async (c) => {
  try {
    await storage.deletePhase(c.req.param("id"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting phase:", error);
    return c.json({ message: "Failed to delete phase" }, 400);
  }
});

phasesRoutes.patch("/api/phases/:id/visibility", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const { isPublic } = body ?? {};
    const phase = await storage.updatePhase(c.req.param("id"), { isPublic });
    return c.json(phase);
  } catch (error) {
    console.error("Error updating phase visibility:", error);
    return c.json({ message: "Failed to update phase visibility" }, 400);
  }
});

export default phasesRoutes;
