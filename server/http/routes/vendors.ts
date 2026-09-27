import { Hono } from "hono";
import { storage } from "../../storage";
import { canAccessProject } from "../../services/project-access";
import { removeManagedAssets, storeUploadedAsset } from "../../services/assets";
import { checkStorageLimit, entitlementMessages } from "../../entitlements";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { toUploadedFile } from "../lib/multipart";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

const vendorsRoutes = new Hono<{ Variables: AuthVariables }>();

vendorsRoutes.get("/api/projects/:projectId/vendors", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    if (!projectId || projectId === "None" || !/^[0-9a-fA-F-]{36}$/.test(projectId)) {
      return c.json({ message: "Invalid projectId" }, 400);
    }
    const vendors = await storage.getVendorsByProjectId(projectId);
    return c.json(vendors);
  } catch (error) {
    console.error("Error fetching vendors:", error);
    return c.json({ message: "Failed to fetch vendors" }, 500);
  }
});

vendorsRoutes.post("/api/vendors", requireAuth, async (c) => {
  try {
    const data = await readJsonBody(c);
    if (data?.projectId) {
      const project = await storage.getProject(data.projectId);
      if (project?.isArchived) {
        return c.json({ message: "This project is archived and can't accept new vendors. Unarchive it first." }, 409);
      }
    }
    const vendor = await storage.createVendor(data);
    return c.json(vendor);
  } catch (error) {
    console.error("Error creating vendor:", error);
    return c.json({ message: "Failed to create vendor" }, 400);
  }
});

vendorsRoutes.patch("/api/vendors/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const existing = await storage.getVendor(id);
    if (existing) {
      const project = await storage.getProject(existing.projectId);
      if (project?.isArchived) {
        return c.json({ message: "This project is archived and its vendors can't be edited. Unarchive it first." }, 409);
      }
    }
    const body = await readJsonBody(c);
    const vendor = await storage.updateVendor(id, body);
    return c.json(vendor);
  } catch (error) {
    console.error("Error updating vendor:", error);
    return c.json({ message: "Failed to update vendor" }, 400);
  }
});

vendorsRoutes.delete("/api/vendors/:id", requireAuth, async (c) => {
  try {
    await storage.deleteVendor(c.req.param("id"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting vendor:", error);
    return c.json({ message: "Failed to delete vendor" }, 400);
  }
});

vendorsRoutes.post("/api/vendors/:id/logo", requireAuth, async (c) => {
  try {
    const form = await c.req.parseBody();
    const file = await toUploadedFile(form.logo);
    if (!file) return c.json({ message: "Logo is required" }, 400);
    const vendor = await storage.getVendor(c.req.param("id"));
    if (!vendor) return c.json({ message: "Vendor not found" }, 404);
    const project = await storage.getProject(vendor.projectId);
    if (project?.isArchived) {
      return c.json({ message: "This project is archived and its vendors can't be edited. Unarchive it first." }, 409);
    }
    const storageLimit = await checkStorageLimit(file.size);
    if (!storageLimit.allowed) {
      return c.json({ message: entitlementMessages.storageBytes(storageLimit.limit) }, 403);
    }
    const uploaded = await storeUploadedAsset("vendors/logo", file, {
      projectId: vendor.projectId,
      uploadedBy: c.get("user")?.claims.sub,
    });
    const restoreOld = await removeManagedAssets([vendor.logoUrl], { replacing: true });
    try {
      return c.json(await storage.updateVendor(vendor.id, { logoUrl: uploaded.url }));
    } catch (error) {
      await restoreOld();
      await removeManagedAssets([uploaded.url]);
      throw error;
    }
  } catch (error) {
    console.error("Error updating vendor logo:", error);
    return c.json({ message: "Failed to update vendor logo" }, 400);
  }
});

vendorsRoutes.get("/api/vendors/:id/costs", requireAuth, async (c) => {
  try {
    const vendor = await storage.getVendor(c.req.param("id"));
    if (!vendor) return c.json({ message: "Vendor not found" }, 404);
    if (!(await canAccessProject(vendor.projectId, c.get("user")!.claims.sub, false))) {
      return c.json({ message: "Vendor access denied" }, 403);
    }

    const [costs, tasks, phases] = await Promise.all([
      storage.getTaskCostsByVendorId(vendor.id),
      storage.getTasksByProjectId(vendor.projectId),
      storage.getPhasesByProjectId(vendor.projectId),
    ]);
    const tasksById = new Map(tasks.map((task) => [task.id, task]));
    const phasesById = new Map(phases.map((phase) => [phase.id, phase]));

    const phaseTotals = new Map<string, { phaseId: string; phaseName: string; total: number }>();
    let total = 0;
    for (const cost of costs) {
      const amount = Number(cost.amount) || 0;
      total += amount;
      const task = tasksById.get(cost.taskId);
      const phase = task ? phasesById.get(task.phaseId) : undefined;
      const phaseId = phase?.id ?? "unknown";
      const phaseName = phase?.name ?? "Other";
      const existing = phaseTotals.get(phaseId);
      if (existing) existing.total += amount;
      else phaseTotals.set(phaseId, { phaseId, phaseName, total: amount });
    }

    return c.json({ total, phases: Array.from(phaseTotals.values()) });
  } catch (error) {
    console.error("Error fetching vendor costs:", error);
    return c.json({ message: "Failed to fetch vendor costs" }, 500);
  }
});

export default vendorsRoutes;
