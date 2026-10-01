import { Hono } from "hono";
import { storage } from "../../storage";
import { insertPhaseSchema } from "@database/schema";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { archivePhase, NotFoundError, unarchivePhase } from "../../services/archive";
import { EntitlementLimitError } from "../../entitlements";
import { canAccessProject } from "../../services/project-access";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}


// Routes keyed by a phase/vendor id resolve the owning project here; the
// /api/projects/:projectId/* middleware doesn't cover them.
async function canUseProject(c: import("hono").Context<{ Variables: AuthVariables }>, projectId: string | undefined, write: boolean, allowWhenArchived = false) {
  return Boolean(projectId) && canAccessProject(projectId!, c.get("user")!.claims.sub, write, { allowWhenArchived });
}
const phaseDenied = (c: import("hono").Context) => c.json({ message: "Phase access denied" }, 403);

const phasesRoutes = new Hono<{ Variables: AuthVariables }>();

phasesRoutes.post("/api/phases", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertPhaseSchema.parse(body);
    if (!(await canUseProject(c, data.projectId, true))) return phaseDenied(c);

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
    if (!existing) {
      return c.json({ message: "Phase not found" }, 404);
    }
    if (!(await canUseProject(c, existing.projectId, true))) return phaseDenied(c);
    if (existing.isArchived) {
      return c.json({ message: "This phase is archived and can't be edited. Unarchive it first." }, 409);
    }
    const updateData: any = await readJsonBody(c);

    if (updateData.startDate && typeof updateData.startDate === "string") {
      updateData.startDate = updateData.startDate ? new Date(updateData.startDate) : null;
    }
    if (updateData.endDate && typeof updateData.endDate === "string") {
      updateData.endDate = updateData.endDate ? new Date(updateData.endDate) : null;
    }

    const data = insertPhaseSchema.partial().omit({ projectId: true }).parse(updateData);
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
    if (!(await canUseProject(c, phase.projectId, true, true))) return phaseDenied(c);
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
    const existing = await storage.getPhase(id);
    if (existing && !(await canUseProject(c, existing.projectId, true, true))) return phaseDenied(c);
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
    const existing = await storage.getPhase(c.req.param("id"));
    if (!existing) {
      return c.json({ message: "Phase not found" }, 404);
    }
    if (!(await canUseProject(c, existing.projectId, true))) return phaseDenied(c);
    await storage.deletePhase(existing.id);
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
    const existing = await storage.getPhase(c.req.param("id"));
    if (!existing) {
      return c.json({ message: "Phase not found" }, 404);
    }
    if (!(await canUseProject(c, existing.projectId, true))) return phaseDenied(c);
    const phase = await storage.updatePhase(c.req.param("id"), { isPublic });
    return c.json(phase);
  } catch (error) {
    console.error("Error updating phase visibility:", error);
    return c.json({ message: "Failed to update phase visibility" }, 400);
  }
});

export default phasesRoutes;
