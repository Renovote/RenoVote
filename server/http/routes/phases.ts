import { Hono } from "hono";
import { storage } from "../../storage";
import { insertPhaseSchema } from "@database/schema";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { archivePhase, NotFoundError, unarchivePhase } from "../../services/archive";
import { EntitlementLimitError } from "../../entitlements";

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

    const project = await storage.getProject(data.projectId);
    if (project?.isArchived) {
      return c.json({ message: "This project is archived and can't accept new phases. Unarchive it first." }, 409);
    }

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
    const id = c.req.param("id");
    const existing = await storage.getPhase(id);
    if (existing?.isArchived) {
      return c.json({ message: "This phase is archived and can't be edited. Unarchive it first." }, 409);
    }
    const updateData: any = await readJsonBody(c);

    if (updateData.startDate && typeof updateData.startDate === "string") {
      updateData.startDate = updateData.startDate ? new Date(updateData.startDate) : null;
    }
    if (updateData.endDate && typeof updateData.endDate === "string") {
      updateData.endDate = updateData.endDate ? new Date(updateData.endDate) : null;
    }

    const data = insertPhaseSchema.partial().parse(updateData);
    const phase = await storage.updatePhase(id, data);
    return c.json(phase);
  } catch (error) {
    console.error("Error updating phase:", error);
    return c.json({ message: "Failed to update phase" }, 400);
  }
});

phasesRoutes.post("/api/phases/:id/archive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const phase = await storage.getPhase(id);
    if (!phase) {
      return c.json({ message: "Phase not found" }, 404);
    }
    await archivePhase(id);
    return c.json(await storage.getPhase(id));
  } catch (error) {
    console.error("Error archiving phase:", error);
    return c.json({ message: "Failed to archive phase" }, 500);
  }
});

phasesRoutes.post("/api/phases/:id/unarchive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    await unarchivePhase(id);
    return c.json(await storage.getPhase(id));
  } catch (error) {
    if (error instanceof EntitlementLimitError || error instanceof NotFoundError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error unarchiving phase:", error);
    return c.json({ message: "Failed to unarchive phase" }, 500);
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
