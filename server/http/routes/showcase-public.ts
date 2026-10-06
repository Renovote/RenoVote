import { Hono } from "hono";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { projects, publishedVersions, addresses, insertFeaturedItemSchema } from "@database/schema";
import { canAccessProject } from "../../services/project-access";
import { resolvePublicLinks } from "../../services/affiliate-links";
import { runInBackground } from "../lib/background";
import {
  getEntitlements,
  checkItemsPerProjectLimit,
  entitlementMessages,
  EntitlementLimitError,
  withEntitlementLock,
} from "../../entitlements";
import {
  fieldIsPublic,
  projectPublicCosts,
  projectPublicFloorplanRooms,
  projectPublicItems as projectItems,
  projectMediaAccess,
  projectPublicProject,
  publicBoolean,
  snapshotArray,
  snapshotRecord,
} from "../../services/public-projection";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const projectPublicItems = (...args: Parameters<typeof projectItems>) => projectItems(...args).map(item => projectMediaAccess(item, getEntitlements().showcaseVideo));

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

function noCache(c: import("hono").Context): void {
  c.header("Cache-Control", "no-cache, no-store, must-revalidate");
  c.header("Pragma", "no-cache");
  c.header("Expires", "0");
}

const showcasePublicRoutes = new Hono<{ Variables: AuthVariables }>();

showcasePublicRoutes.get("/api/public/branding", (c) => {
  return c.json({ renovoteBranding: getEntitlements().renovoteBranding });
});

showcasePublicRoutes.get("/api/public-addresses", async (c) => {
  try {
    c.header("Cache-Control", "no-store");
    return c.json(await storage.getPublicAddresses());
  } catch (error) {
    console.error("Error fetching public addresses:", error);
    return c.json({ message: "Failed to fetch public addresses" }, 500);
  }
});

showcasePublicRoutes.get("/api/public-projects", async (c) => {
  try {
    noCache(c);

    const publishedProjects = await (db as any)
      .select({
        project: publishedVersions.projectSnapshot,
        fallbackProject: projects,
        publishedAt: publishedVersions.createdAt,
      })
      .from(publishedVersions)
      .innerJoin(projects, eq(publishedVersions.projectId, projects.id))
      .where(and(eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)));

    return c.json(
      publishedProjects.flatMap((row: any) => {
        const project = projectPublicProject(row.project, undefined, undefined, getEntitlements()) ?? projectPublicProject(row.fallbackProject, undefined, undefined, getEntitlements());
        return project ? [{ ...project, publishedAt: row.publishedAt }] : [];
      }),
    );
  } catch (error) {
    console.error("Error fetching public projects:", error);
    return c.json({ message: "Failed to fetch public projects" }, 500);
  }
});

// Public showcase metadata is read from the current project, but only when
// the project has an explicitly published public version.
showcasePublicRoutes.get("/api/showcase/:projectId", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [row] = await (db as any)
      .select({ project: projects, projectSnapshot: publishedVersions.projectSnapshot, settings: publishedVersions.visibilitySettings, notesSnapshot: { ideas: publishedVersions.ideas, tasks: publishedVersions.tasks, featuredItems: publishedVersions.featuredItems } })
      .from(projects)
      .innerJoin(publishedVersions, and(eq(publishedVersions.projectId, projects.id), eq(publishedVersions.isLatestPublished, true)))
      .where(and(eq(projects.id, projectId), eq(projects.isPublic, true)))
      .limit(1);
    if (!row) return c.json({ message: "Public project not found" }, 404);
    c.header("Cache-Control", "no-cache, no-store, must-revalidate");
    // Vendor visibility uses the current project vendor list, matching the public vendor endpoint.
    const copy = snapshotRecord(snapshotRecord(row.projectSnapshot).showcaseCopy);
    if (publicBoolean(snapshotRecord(row.settings).showVendorsPublic) && snapshotArray(copy.notes).some(note => typeof note.anchor === "string" && note.anchor.startsWith("vendor:"))) {
      row.notesSnapshot.vendors = await storage.getVendorsByProjectId(projectId);
    }
    const projected = projectPublicProject(row.projectSnapshot, row.settings, row.notesSnapshot, getEntitlements()) ?? projectPublicProject(row.project, row.settings, row.notesSnapshot, getEntitlements());
    if (!projected) return c.json({ message: "Public project not found" }, 404);
    return c.json(projected);
  } catch (error) {
    console.error("Error fetching showcase project:", error);
    return c.json({ message: "Failed to fetch project" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/phases", async (c) => {
  try {
    noCache(c);
    const projectId = c.req.param("projectId");

    const [latestPublished] = await (db as any)
      .select({
        phases: publishedVersions.phases,
        visibilitySettings: publishedVersions.visibilitySettings,
        phaseOverrides: publishedVersions.phaseOverrides,
      })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);

    if (!latestPublished) {
      return c.json([]);
    }

    return c.json(projectPublicItems("phase", latestPublished.phases, latestPublished.visibilitySettings, latestPublished.phaseOverrides));
  } catch (error) {
    console.error("Error fetching showcase phases:", error);
    return c.json({ message: "Failed to fetch phases" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/ideas", async (c) => {
  try {
    noCache(c);
    const projectId = c.req.param("projectId");

    const [latestPublished] = await (db as any)
      .select({
        ideas: publishedVersions.ideas,
        visibilitySettings: publishedVersions.visibilitySettings,
        ideaOverrides: publishedVersions.ideaOverrides,
      })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);

    if (!latestPublished) {
      return c.json([]);
    }

    const publicIdeas = projectPublicItems("idea", latestPublished.ideas, latestPublished.visibilitySettings, latestPublished.ideaOverrides);
    const ideasWithVotes = await Promise.all(
      publicIdeas.map(async (idea: any) => {
        const votes = await storage.getVotesByIdeaId(idea.id);
        const totalVotes = votes.reduce((sum, vote) => sum + vote.value, 0);
        return { ...idea, votes: totalVotes };
      }),
    );
    return c.json(ideasWithVotes);
  } catch (error) {
    console.error("Error fetching showcase ideas:", error);
    return c.json({ message: "Failed to fetch ideas" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/floorplan-rooms", async (c) => {
  try {
    noCache(c);
    const projectId = c.req.param("projectId");

    const [published] = await (db as any)
      .select({
        rooms: publishedVersions.floorplanRooms,
        phases: publishedVersions.phases,
        settings: publishedVersions.visibilitySettings,
        overrides: publishedVersions.phaseOverrides,
      })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .innerJoin(addresses, eq(addresses.id, projects.addressId))
      .where(
        and(
          eq(publishedVersions.projectId, projectId),
          eq(publishedVersions.isLatestPublished, true),
          eq(projects.isPublic, true),
          eq(addresses.isPublic, true),
        ),
      )
      .limit(1);
    if (!published) return c.json([]);
    const publicPhaseIds = new Set(
      projectPublicItems("phase", published.phases, published.settings, published.overrides).map((phase) => phase.id),
    );
    return c.json(projectPublicFloorplanRooms(published.rooms, published.settings, publicPhaseIds));
  } catch (error) {
    console.error("Error fetching showcase floorplan rooms:", error);
    return c.json({ message: "Failed to fetch floorplan rooms" }, 500);
  }
});

showcasePublicRoutes.get("/api/projects/:projectId/floorplan-background", requireAuth, async (c) => {
  const projectId = c.req.param("projectId");
  const project = await storage.getProject(projectId);
  const address = project ? await storage.getAddress(project.addressId) : undefined;
  return c.json({
    effectiveFloorplanUrl: project?.useAddressFloorplan
      ? address?.floorplanUrl ?? project.floorplanUrl ?? null
      : project?.floorplanUrl ?? null,
  });
});

showcasePublicRoutes.get("/api/showcase/:projectId/floorplan-background", async (c) => {
  const projectId = c.req.param("projectId");
  const [row] = await (db as any)
    .select({
      projectFloorplanUrl: projects.floorplanUrl,
      useAddressFloorplan: projects.useAddressFloorplan,
      addressFloorplanUrl: addresses.floorplanUrl,
    })
    .from(projects)
    .innerJoin(addresses, eq(addresses.id, projects.addressId))
    .where(and(eq(projects.id, projectId), eq(projects.isPublic, true), eq(addresses.isPublic, true)))
    .limit(1);
  if (!row) return c.json({ effectiveFloorplanUrl: null });
  return c.json({
    effectiveFloorplanUrl: row.useAddressFloorplan ? row.addressFloorplanUrl ?? row.projectFloorplanUrl ?? null : row.projectFloorplanUrl ?? null,
  });
});

showcasePublicRoutes.get("/api/showcase/:projectId/tasks", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [published] = await (db as any)
      .select({ tasks: publishedVersions.tasks, overrides: publishedVersions.taskOverrides, settings: publishedVersions.visibilitySettings })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    if (!published) return c.json([]);
    return c.json(projectPublicItems("task", published.tasks, published.settings, published.overrides));
  } catch (error) {
    console.error("Error fetching showcase tasks:", error);
    return c.json({ message: "Failed to fetch tasks" }, 500);
  }
});

const getProjectCostItems = async (projectId: string) => {
  const projectPhases = await storage.getPhasesByProjectId(projectId);
  return (await Promise.all(projectPhases.map((phase) => storage.getCostItemsByPhaseId(phase.id)))).flat();
};

showcasePublicRoutes.get("/api/projects/:projectId/cost-items", requireAuth, async (c) => {
  try {
    return c.json(await getProjectCostItems(c.req.param("projectId")));
  } catch (error) {
    console.error("Error fetching project cost items:", error);
    return c.json({ message: "Failed to fetch cost items" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/cost-items", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [published] = await (db as any)
      .select({ phases: publishedVersions.phases, costs: publishedVersions.costItems, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.phaseOverrides })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    if (!published) return c.json([]);
    return c.json(projectPublicCosts("phase", published.phases, published.costs, published.settings, published.overrides));
  } catch (error) {
    console.error("Error fetching showcase cost items:", error);
    return c.json({ message: "Failed to fetch cost items" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/task-costs", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [published] = await (db as any)
      .select({ tasks: publishedVersions.tasks, costs: publishedVersions.taskCosts, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.taskOverrides })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    if (!published) return c.json([]);
    const costs = projectPublicCosts("task", published.tasks, published.costs, published.settings, published.overrides);
    const vendors = await storage.getVendorsByProjectId(projectId);
    const vendorsById = new Map(vendors.map((vendor) => [vendor.id, vendor]));
    return c.json(
      costs.map(({ vendorId, ...cost }) => {
        const vendor = vendorId ? vendorsById.get(vendorId as string) : undefined;
        if (vendor?.showPricePublic) {
          return { ...cost, vendorId: vendor.id, vendorName: vendor.businessName ?? vendor.contactName ?? "Vendor" };
        }
        return { ...cost, vendorId: null, vendorName: vendorId ? "Vendor" : null };
      }),
    );
  } catch (error) {
    console.error("Error fetching showcase task costs:", error);
    return c.json({ message: "Failed to fetch task costs" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/featured-items", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [published] = await (db as any)
      .select({ ideas: publishedVersions.ideas, items: publishedVersions.featuredItems, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.ideaOverrides })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    if (!published) return c.json([]);
    const publicIdeaIds = new Set(projectPublicItems("idea", published.ideas, published.settings, []).map((idea) => idea.id));
    const settings = snapshotRecord(published.settings);
    const overrides = snapshotArray(published.overrides);
    const visible = snapshotArray(published.items).filter((item) => publicIdeaIds.has(item.ideaId) && publicBoolean(item.isPublic));
    // On plans where RenoVote controls affiliate revenue, the owner's affiliate credit
    // is removed here, at serve time, and RenoVote's own link is used once the main
    // site has said it has one. The saved link is never modified. The visitor is
    // answered at once, with the plain link until then: the question to the main site
    // runs in the background and is retried (see services/affiliate-links.ts).
    const links = await resolvePublicLinks(
      visible.map((item) => ({ sourceUrl: item.sourceUrl as string | null, renovoteAffiliate: publicBoolean(item.renovoteAffiliate) })),
      getEntitlements().affiliateControl,
      { background: (work) => runInBackground(c, work) },
    );
    const items = visible.map(({ id, ideaId, taskId, name, description, imageUrl, retailerName, observedPrice, purchasedPrice, currency, scrapedAt }, index) => {
      const result: Record<string, unknown> = { id, ideaId, taskId, sourceUrl: links[index].sourceUrl, name, description, imageUrl, retailerName, currency, scrapedAt, renovoteAffiliate: links[index].renovoteAffiliate };
      const override = overrides.find((candidate) => candidate.ideaId === ideaId);
      if (fieldIsPublic("price", settings, override)) {
        result.observedPrice = observedPrice;
        result.purchasedPrice = purchasedPrice;
      }
      return result;
    });
    return c.json(items);
  } catch (error) {
    console.error("Error fetching showcase featured items:", error);
    return c.json({ message: "Failed to fetch featured items" }, 500);
  }
});

showcasePublicRoutes.get("/api/showcase/:projectId/task-photos", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [published] = await (db as any)
      .select({ tasks: publishedVersions.tasks, photos: publishedVersions.taskPhotos, settings: publishedVersions.visibilitySettings, overrides: publishedVersions.taskOverrides })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    if (!published) return c.json([]);
    const publicTaskIds = new Set(projectPublicItems("task", published.tasks, published.settings, published.overrides).map((task) => task.id));
    return c.json(
      snapshotArray(published.photos)
        .filter((photo) => publicTaskIds.has(photo.taskId) && projectMediaAccess(photo, getEntitlements().showcaseVideo).photoUrl)
        .map(({ id, taskId, photoUrl, caption, photoType, order }) => ({ id, taskId, photoUrl, caption, photoType, order })),
    );
  } catch (error) {
    console.error("Error fetching public task photos:", error);
    return c.json({ message: "Failed to fetch task photos" }, 500);
  }
});

showcasePublicRoutes.get("/api/projects/:projectId/task-photos", requireAuth, async (c) => {
  const tasksList = await storage.getTasksByProjectId(c.req.param("projectId"));
  const photos = await Promise.all(tasksList.map((task) => storage.getTaskPhotos(task.id)));
  return c.json(photos.flat());
});

showcasePublicRoutes.get("/api/projects/:projectId/featured-items", requireAuth, async (c) => {
  return c.json(await storage.getFeaturedItemsByProjectId(c.req.param("projectId")));
});

showcasePublicRoutes.post("/api/ideas/:ideaId/featured-items", requireAuth, async (c) => {
  try {
    const idea = await storage.getIdea(c.req.param("ideaId"));
    if (!idea) return c.json({ message: "Idea not found" }, 404);
    if (!(await canAccessProject(idea.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Item access denied" }, 403);
    }
    const body = await readJsonBody(c);
    const parsed = insertFeaturedItemSchema.parse({ ...body, ideaId: idea.id });
    for (const value of [parsed.observedPrice, parsed.purchasedPrice]) {
      if (value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        return c.json({ message: "Invalid price" }, 400);
      }
    }
    parsed.taskId = idea.taskId;

    const item = await withEntitlementLock(async () => {
      const itemLimit = await checkItemsPerProjectLimit(idea.projectId);
      if (!itemLimit.allowed) {
        throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(itemLimit.limit));
      }
      return storage.createFeaturedItem(parsed);
    });

    return c.json(item, 201);
  } catch (error) {
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    return c.json({ message: "Failed to create featured item" }, 400);
  }
});

showcasePublicRoutes.patch("/api/featured-items/:id", requireAuth, async (c) => {
  try {
    const item = await storage.getFeaturedItem(c.req.param("id"));
    const idea = item ? await storage.getIdea(item.ideaId) : undefined;
    if (!idea || !(await canAccessProject(idea.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Item access denied" }, 403);
    }
    const body = await readJsonBody(c);
    const parsed = insertFeaturedItemSchema.partial().omit({ ideaId: true, taskId: true }).parse(body);
    for (const value of [parsed.observedPrice, parsed.purchasedPrice]) {
      if (value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        return c.json({ message: "Invalid price" }, 400);
      }
    }
    return c.json(await storage.updateFeaturedItem(c.req.param("id"), parsed));
  } catch (error) {
    return c.json({ message: "Failed to update featured item" }, 400);
  }
});

showcasePublicRoutes.delete("/api/featured-items/:id", requireAuth, async (c) => {
  const item = await storage.getFeaturedItem(c.req.param("id"));
  const idea = item ? await storage.getIdea(item.ideaId) : undefined;
  if (!idea || !(await canAccessProject(idea.projectId, c.get("user")!.claims.sub, true))) {
    return c.json({ message: "Item access denied" }, 403);
  }
  await storage.deleteFeaturedItem(c.req.param("id"));
  return c.json({ success: true });
});

// Phase list + budget summary (project-scoped, authenticated)
showcasePublicRoutes.get("/api/projects/:projectId/phases", requireAuth, async (c) => {
  try {
    const phasesList = await storage.getPhasesByProjectId(c.req.param("projectId"));
    return c.json(phasesList);
  } catch (error) {
    console.error("Error fetching phases:", error);
    return c.json({ message: "Failed to fetch phases" }, 500);
  }
});

showcasePublicRoutes.get("/api/projects/:projectId/budget-summary", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [phasesList, tasksList, vendors] = await Promise.all([
      storage.getPhasesByProjectId(projectId),
      storage.getTasksByProjectId(projectId),
      storage.getVendorsByProjectId(projectId),
    ]);

    const [costItemsByPhaseEntries, taskCostsByTaskEntries] = await Promise.all([
      Promise.all(
        phasesList.map(async (phase) => ({
          phaseId: phase.id,
          items: await storage.getCostItemsByPhaseId(phase.id),
        })),
      ),
      Promise.all(
        tasksList.map(async (task) => ({
          taskId: task.id,
          costs: await storage.getTaskCosts(task.id),
        })),
      ),
    ]);

    const costItemsByPhase = new Map<string, (typeof costItemsByPhaseEntries)[number]["items"]>();
    for (const entry of costItemsByPhaseEntries) {
      costItemsByPhase.set(entry.phaseId, entry.items);
    }

    const taskCostsByTaskId = new Map<string, (typeof taskCostsByTaskEntries)[number]["costs"]>();
    for (const entry of taskCostsByTaskEntries) {
      taskCostsByTaskId.set(entry.taskId, entry.costs);
    }

    const tasksById = new Map(tasksList.map((task) => [task.id, task] as const));
    const vendorsById = new Map(vendors.map((vendor) => [vendor.id, vendor] as const));
    const allCategories = new Set<string>();

    const toAmount = (value: unknown): number => {
      if (value == null) return 0;
      if (typeof value === "number") {
        return Number.isFinite(value) ? value : 0;
      }
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const toIsoString = (value: unknown): string | null => {
      if (!value) return null;
      if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value.toISOString();
      }
      const parsed = new Date(value as string);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    };

    const buildSparkline = (entries: Array<{ amount: number; occurredOn: string | null }>) => {
      const sorted = [...entries].sort((a, b) => {
        const left = a.occurredOn ?? "";
        const right = b.occurredOn ?? "";
        if (left === right) return 0;
        return left < right ? -1 : 1;
      });
      let running = 0;
      return sorted.map((entry) => {
        running += entry.amount;
        return { date: entry.occurredOn, total: running };
      });
    };

    const phaseSummaries = phasesList.map((phase) => {
      const phaseCostItems = costItemsByPhase.get(phase.id) ?? [];
      const phaseTasks = tasksList.filter((task) => task.phaseId === phase.id);
      const phaseTaskCosts = phaseTasks.flatMap((task) => taskCostsByTaskId.get(task.id) ?? []);

      const ledger = [] as Array<{
        id: string;
        type: "costItem" | "taskCost";
        label: string;
        category: string;
        description: string | null;
        amount: number;
        estimated: number | null;
        occurredOn: string | null;
        taskId?: string | null;
        taskName?: string | null;
        vendorId?: string | null;
        vendorName?: string | null;
      }>;

      let costItemEstimatedTotal = 0;
      let costItemActualTotal = 0;

      for (const item of phaseCostItems) {
        const estimated = toAmount(item.estimatedCost);
        const actual = toAmount(item.actualCost);
        costItemEstimatedTotal += estimated;
        costItemActualTotal += actual;
        allCategories.add(item.category);
        ledger.push({
          id: item.id,
          type: "costItem",
          label: item.category,
          category: item.category,
          description: item.description ?? null,
          amount: actual,
          estimated,
          occurredOn: toIsoString(item.updatedAt ?? item.createdAt ?? null),
        });
      }

      let taskActualTotal = 0;

      for (const cost of phaseTaskCosts) {
        const amount = toAmount(cost.amount);
        taskActualTotal += amount;
        const task = tasksById.get(cost.taskId);
        const vendor = cost.vendorId ? vendorsById.get(cost.vendorId) : undefined;
        ledger.push({
          id: cost.id,
          type: "taskCost",
          label: task?.name ?? "Task Cost",
          category: task?.name ?? "Task Cost",
          description: cost.description ?? null,
          amount,
          estimated: null,
          occurredOn: toIsoString(cost.paidDate ?? cost.createdAt ?? null),
          taskId: cost.taskId,
          taskName: task?.name ?? null,
          vendorId: cost.vendorId ?? null,
          vendorName: vendor?.businessName ?? vendor?.contactName ?? null,
        });
      }

      const phaseEstimate = toAmount((phase as any)?.estimatedCost ?? 0);
      const estimatedTotal = phaseEstimate + costItemEstimatedTotal;
      const actualTotal = costItemActualTotal + taskActualTotal;
      const variance = actualTotal - estimatedTotal;

      const sparkline = buildSparkline(ledger.map((entry) => ({ amount: entry.amount, occurredOn: entry.occurredOn })));

      const isCompleted = phaseTasks.length > 0 && phaseTasks.every((task) => task.status === "completed");

      return {
        id: phase.id,
        name: phase.name ?? "Phase",
        progress: typeof (phase as any)?.progress === "number" ? (phase as any)?.progress : null,
        order: typeof (phase as any)?.order === "number" ? (phase as any)?.order : null,
        isCompleted,
        totals: {
          actual: actualTotal,
          estimated: estimatedTotal,
          variance,
          costItemActual: costItemActualTotal,
          taskActual: taskActualTotal,
          phaseEstimate,
        },
        categories: Array.from(new Set(phaseCostItems.map((item) => item.category))),
        ledger,
        sparkline,
      };
    });

    phaseSummaries.sort((a, b) => {
      const left = a.order ?? 0;
      const right = b.order ?? 0;
      if (left === right) return a.name.localeCompare(b.name);
      return left - right;
    });

    return c.json({
      projectId,
      generatedAt: new Date().toISOString(),
      vendors: vendors.map((vendor) => ({
        id: vendor.id,
        name: vendor.businessName ?? vendor.contactName ?? vendor.email ?? "Vendor",
      })),
      categories: Array.from(allCategories),
      phases: phaseSummaries,
    });
  } catch (error) {
    console.error("Error building budget summary:", error);
    return c.json({ message: "Failed to build budget summary" }, 500);
  }
});

export default showcasePublicRoutes;
