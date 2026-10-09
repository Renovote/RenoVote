import { mergeShowcaseCopy } from "../../services/showcase-copy";
import { cleanupShowcaseVideos, uploadShowcaseVideo, validateVideoAssets } from "../../services/showcase-video";
import { readFormFile } from "../lib/multipart";
import { bodyLimit } from "hono/body-limit";
import { MAX_VIDEO_UPLOAD_BYTES } from "../../config/runtime";
import { storeMediaAsset, validateMediaUrl } from "../../services/media";
import { Hono } from "hono";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { collectOwnedAssetKeys, purgeAssetKeys } from "../../services/assets";
import {
  insertProjectSchema,
  insertProjectVisibilitySettingsSchema,
  insertPhaseVisibilityOverrideSchema,
  insertIdeaVisibilityOverrideSchema,
  insertTaskVisibilityOverrideSchema,
  projects,
  phases,
  ideas,
  tasks,
  phaseVisibilityOverrides,
  ideaVisibilityOverrides,
  taskVisibilityOverrides,
  publishedVersions,
  type Project,
} from "@database/schema";
import {
  getEntitlements,
  checkActiveProjectLimit,
  checkPublicShowcaseLimit,
  entitlementMessages,
  EntitlementLimitError,
  withEntitlementLock,
} from "../../entitlements";
import { projectPublicSettings } from "../../services/public-projection";
import { archiveProject, NotFoundError, unarchiveProject } from "../../services/archive";
import { requireAuth, type AuthVariables } from "../middleware/auth";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

const capturePublicSnapshotSources = async (projectId: string) => {
  const project = await storage.getProject(projectId);
  if (!project) throw new Error("Project not found");
  const [projectPhases, projectTasks, projectIdeas, settings] = await Promise.all([
    storage.getPhasesByProjectId(projectId),
    storage.getTasksByProjectId(projectId),
    storage.getIdeasByProjectId(projectId),
    storage.getVisibilitySettings(projectId),
  ]);
  const [costItems, taskCosts, featuredItems, taskPhotoGroups, addressRooms, projectRooms] = await Promise.all([
    Promise.all(projectPhases.map((phase) => storage.getCostItemsByPhaseId(phase.id))).then((groups) => groups.flat()),
    Promise.all(projectTasks.map((task) => storage.getTaskCosts(task.id))).then((groups) => groups.flat()),
    storage.getFeaturedItemsByProjectId(projectId),
    Promise.all(projectTasks.map((task) => storage.getTaskPhotos(task.id))),
    storage.getAddressFloorplanRooms(project.addressId),
    storage.getFloorplanRoomsByProjectId(project.id),
  ]);
  const floorplanRooms =
    project.useAddressFloorplan || (projectRooms.length === 0 && addressRooms.length > 0) ? addressRooms : projectRooms;
  return {
    project,
    phases: projectPhases,
    tasks: projectTasks,
    ideas: projectIdeas,
    settings,
    costItems,
    taskCosts,
    featuredItems,
    taskPhotos: taskPhotoGroups.flat(),
    floorplanRooms,
  };
};

// A project only appears in the public showcase when its address is public too,
// so sharing a project must share its address.
const ensureAddressPublic = async (addressId: string) => {
  const address = await storage.getAddress(addressId);
  if (address && !address.isPublic) await storage.updateAddress(addressId, { isPublic: true });
};

// Creates the live showcase version from the project's current public content.
const publishProjectVersion = async (projectId: string, userId: string, description?: string) => {
  const snapshotSources = await capturePublicSnapshotSources(projectId);
  const { phases: currentPhases, tasks: currentTasks, ideas: currentIdeas, settings } = snapshotSources;
  const phaseOverrides = await (db as any)
    .select()
    .from(phaseVisibilityOverrides)
    .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
    .where(eq(phases.projectId, projectId));
  const taskOverrides = await (db as any)
    .select()
    .from(taskVisibilityOverrides)
    .innerJoin(tasks, eq(taskVisibilityOverrides.taskId, tasks.id))
    .where(eq(tasks.projectId, projectId));
  const ideaOverrides = await (db as any)
    .select()
    .from(ideaVisibilityOverrides)
    .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
    .where(eq(ideas.projectId, projectId));

  const latestVersion = await storage.getLatestPublishedVersion(projectId);
  const versionNumber = (latestVersion?.versionNumber || 0) + 1;

  await (db as any).update(publishedVersions).set({ isLatestPublished: false }).where(eq(publishedVersions.projectId, projectId));

  return storage.createPublishedVersion({
    projectId,
    versionNumber,
    description,
    publishedBy: userId,
    isSnapshot: true,
    isLatestPublished: true,
    label: description || `Version ${versionNumber}`,
    phases: currentPhases,
    tasks: currentTasks,
    ideas: currentIdeas,
    visibilitySettings: settings || {},
    phaseOverrides: phaseOverrides.map((o: any) => o.phase_visibility_overrides),
    taskOverrides: taskOverrides.map((o: any) => o.task_visibility_overrides),
    ideaOverrides: ideaOverrides.map((o: any) => o.idea_visibility_overrides),
    projectSnapshot: snapshotSources.project,
    costItems: snapshotSources.costItems,
    taskCosts: snapshotSources.taskCosts,
    featuredItems: snapshotSources.featuredItems,
    taskPhotos: snapshotSources.taskPhotos,
    floorplanRooms: snapshotSources.floorplanRooms,
  });
};

// Opt-in per project: nothing goes live on its own unless autoPublish is on.
const autoPublishIfEnabled = async (projectId: string, userId: string) => {
  try {
    const project = await storage.getProject(projectId);
    if (!project?.autoPublish || !project.isPublic || project.isArchived) return;
    await publishProjectVersion(projectId, userId, "Auto-published");
  } catch (error) {
    console.error("Auto-publish failed:", error);
  }
};

const projectsRoutes = new Hono<{ Variables: AuthVariables }>();

projectsRoutes.post("/api/projects/:projectId/media", requireAuth, bodyLimit({ maxSize: MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024 }), async c => {
  try {
    const project = await storage.getProject(c.req.param("projectId"));
    if (!project) return c.json({ message: "Project not found" }, 404);
    const file = await readFormFile(c, "media");
    if (!file) return c.json({ message: "Choose an image or video" }, 400);
    return c.json(await storeMediaAsset("project-media", file, { projectId: project.id, addressId: project.addressId, uploadedBy: c.get("user")!.claims.sub }));
  } catch (error) { console.error("Upload failed:", error); return c.json({ message: error instanceof EntitlementLimitError ? error.message : "Upload failed" }, error instanceof EntitlementLimitError ? 403 : 400); }
});

projectsRoutes.post("/api/projects/:projectId/videos/cleanup", requireAuth, async c => {
  try {
    const { urls } = z.object({ urls: z.array(z.string().regex(/^\/assets\/showcase-videos\/[a-zA-Z0-9.-]+$/)).max(100) }).parse(await c.req.json());
    await cleanupShowcaseVideos(c.req.param("projectId"), urls);
    return c.json({ success: true });
  } catch { return c.json({ message: "Could not clean up unused videos" }, 400); }
});

projectsRoutes.post("/api/projects/:projectId/videos", requireAuth, async (c, next) => {
  if (!getEntitlements().showcaseVideo) return c.json({ message: "Showcase videos are included with Plus and higher plans." }, 403);
  await next();
}, bodyLimit({ maxSize: MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024 }), async c => {
  try {
    const project = await storage.getProject(c.req.param("projectId"));
    if (!project) return c.json({ message: "Project not found" }, 404);
    const file = await readFormFile(c, "video");
    if (!file) return c.json({ message: "Choose a video." }, 400);
    return c.json(await uploadShowcaseVideo(file, { projectId: project.id, addressId: project.addressId, uploadedBy: c.get("user")!.claims.sub }));
  } catch (error) {
    console.error("Upload failed:", error);
    return c.json({ message: error instanceof EntitlementLimitError ? error.message : "Upload failed" }, error instanceof EntitlementLimitError ? 403 : 400);
  }
});

// With autoPublish on, successful edits made through project-scoped routes go live.
projectsRoutes.use("/api/projects/:projectId/*", async (c, next) => {
  // Read the id before the handler runs: afterwards the route parameters belong to whichever handler
  // matched last, and a handler that names it `:id` leaves `projectId` empty.
  const projectId = c.req.param("projectId");
  await next();
  const path = new URL(c.req.url).pathname;
  if (c.req.method === "GET" || c.res.status >= 400) return;
  if (/\/(publish|snapshot|rollback|visibility)(\/|$)/.test(path)) return;
  // A handler that already published (the project edit route does, in some cases) must not publish twice.
  if ((c as unknown as { get(key: string): unknown }).get("autoPublished")) return;
  const userId = c.get("user")?.claims.sub;
  if (userId && projectId) await autoPublishIfEnabled(projectId, userId);
});

projectsRoutes.get("/api/projects", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const addressId = c.req.query("addressId");

    let userProjects: Project[];
    if (addressId) {
      userProjects = await storage.getProjectsByAddressId(addressId);
    } else {
      userProjects = await storage.getAllUserProjects(userId);
    }

    return c.json(userProjects);
  } catch (error) {
    console.error("Error fetching projects:", error);
    return c.json({ message: "Failed to fetch projects" }, 500);
  }
});

projectsRoutes.get("/api/projects/:id", requireAuth, async (c) => {
  try {
    const project = await storage.getProject(c.req.param("id"));
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }
    return c.json(project);
  } catch (error) {
    console.error("Error fetching project:", error);
    return c.json({ message: "Failed to fetch project" }, 500);
  }
});

projectsRoutes.post("/api/projects", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const body = await readJsonBody(c);
    const data = insertProjectSchema.parse({ ...body, ownerId: userId });
    for (const field of ["featuredImageUrl", "startingImageUrl"] as const) if (data[field]) data[field] = await validateMediaUrl(data[field]!, "");
    if (body.showcaseCopy !== undefined && body.showcaseCopy !== null) data.showcaseCopy = mergeShowcaseCopy(null, body.showcaseCopy, getEntitlements());
    if (Object.values(data.showcaseCopy?.videos ?? {}).some(video => video?.url.startsWith("/assets/"))) throw new Error("Upload videos after creating the project.");

    const address = await storage.getAddress(data.addressId);
    if (address?.isArchived) {
      return c.json({ message: "This address is archived and can't accept new projects. Unarchive it first." }, 409);
    }

    const project = await withEntitlementLock(async () => {
      const projectLimit = await checkActiveProjectLimit();
      if (!projectLimit.allowed) {
        throw new EntitlementLimitError(entitlementMessages.maxActiveProjects(projectLimit.limit));
      }
      // A project can be created already public (e.g. cloned/imported), which
      // would otherwise skip the showcase check entirely — that check only
      // ever ran on the PATCH transition below.
      if (data.isPublic) {
        const showcaseLimit = await checkPublicShowcaseLimit();
        if (!showcaseLimit.allowed) {
          throw new EntitlementLimitError(entitlementMessages.maxPublicShowcases(showcaseLimit.limit));
        }
      }
      return storage.createProject(data);
    });

    if (project.isPublic) {
      await ensureAddressPublic(project.addressId);
      await autoPublishIfEnabled(project.id, userId);
    }

    return c.json(project);
  } catch (error) {
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error creating project:", error);
    return c.json({ message: "Failed to create project" }, 400);
  }
});

projectsRoutes.patch("/api/projects/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const project = await storage.getProject(id);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }
    if (project.isArchived) {
      return c.json({ message: "This project is archived and can't be edited. Unarchive it first." }, 409);
    }

    const body = (await readJsonBody(c)) as Record<string, unknown>;
    const { floorplanScope, setAsAddressDefault, floorplanUrl, useAddressFloorplan, ...projectUpdates } = body;

    const updates: Record<string, unknown> = { ...projectUpdates };
    delete updates.ownerId;
    delete updates.addressId;
    delete updates.id;
    // Archiving goes through its own routes, which enforce the side effects.
    delete updates.isArchived;
    delete updates.archivedAt;
    for (const field of ["featuredImageUrl", "startingImageUrl"] as const) if (updates[field]) updates[field] = await validateMediaUrl(z.string().parse(updates[field]), id, project[field] ? [project[field]!] : []);
    for (const key of ["estimatedBudget", "actualBudget"]) {
      if (updates[key] !== undefined) {
        updates[key] = z.union([z.null(), z.string().regex(/^\d{1,10}(\.\d{1,2})?$/)]).parse(updates[key]);
      }
    }
    if (updates.contingencyPercent !== undefined) {
      // A share of the estimate held back for the unknown: 0 to 100, at most two decimals.
      updates.contingencyPercent = z
        .union([z.null(), z.union([z.number(), z.string()]).transform(String).pipe(z.string().regex(/^\d{1,3}(\.\d{1,2})?$/)).refine((value) => Number(value) <= 100)])
        .parse(updates.contingencyPercent);
    }
    if (updates.showcaseCopy !== undefined) {
      updates.showcaseCopy = mergeShowcaseCopy(project.showcaseCopy, updates.showcaseCopy, getEntitlements());
      await validateVideoAssets(updates.showcaseCopy as NonNullable<Project["showcaseCopy"]>, id);
    }

    if (updates.autoPublish !== undefined) updates.autoPublish = z.boolean().parse(updates.autoPublish);
    const publishingShowcase = updates.isPublic === true && !project.isPublic;

    let addressFloorplanUrlToApply: string | null = null;

    if (typeof floorplanScope === "string" && typeof floorplanUrl === "string") {
      if (floorplanScope === "project") {
        updates.floorplanUrl = floorplanUrl;
        updates.useAddressFloorplan = false;
      } else if (floorplanScope === "address") {
        updates.useAddressFloorplan = true;
        addressFloorplanUrlToApply = floorplanUrl;
      }
    } else {
      if (typeof floorplanUrl === "string") {
        updates.floorplanUrl = floorplanUrl;
      }
      if (floorplanUrl === null) {
        updates.floorplanUrl = null;
      }
    }

    if (typeof useAddressFloorplan === "boolean") {
      updates.useAddressFloorplan = useAddressFloorplan;
    }

    if (setAsAddressDefault && typeof floorplanUrl === "string") {
      addressFloorplanUrlToApply = floorplanUrl;
    }

    const updatedProject = await withEntitlementLock(async () => {
      if (publishingShowcase) {
        const showcaseLimit = await checkPublicShowcaseLimit();
        if (!showcaseLimit.allowed) throw new EntitlementLimitError(entitlementMessages.maxPublicShowcases(showcaseLimit.limit));
      }
      if (projectUpdates.showcaseCopy !== undefined) {
        const latest = await storage.getProject(id);
        updates.showcaseCopy = mergeShowcaseCopy(latest?.showcaseCopy, projectUpdates.showcaseCopy, getEntitlements());
        await validateVideoAssets(updates.showcaseCopy as NonNullable<Project["showcaseCopy"]>, id);
      }
      return storage.updateProject(id, updates);
    });

    if (addressFloorplanUrlToApply !== null) {
      await storage.updateAddress(project.addressId, { floorplanUrl: addressFloorplanUrlToApply });
    }

    if (publishingShowcase) await ensureAddressPublic(project.addressId);
    // Turning autoPublish on (or sharing with it on) publishes right away.
    if (publishingShowcase || updates.autoPublish === true || updates.showcaseCopy !== undefined) {
      await autoPublishIfEnabled(id, c.get("user")!.claims.sub);
      (c as unknown as { set(key: string, value: unknown): void }).set("autoPublished", true);
    }
    // Videos dropped from the showcase, and cover images that were just swapped out.
    const replaced = (["featuredImageUrl", "startingImageUrl"] as const).flatMap(field => updates[field] !== undefined && project[field] && project[field] !== updates[field] ? [project[field]!] : []);
    const oldVideos = updates.showcaseCopy !== undefined
      ? Object.values(project.showcaseCopy?.videos ?? {}).flatMap(video => video?.url.startsWith("/assets/") ? [video.url] : [])
      : [];
    if (replaced.length || oldVideos.length) {
      await cleanupShowcaseVideos(id, [...oldVideos, ...replaced]).catch(error => console.error("Unused media cleanup failed", error));
    }

    return c.json(await storage.getProject(id) ?? updatedProject);
  } catch (error) {
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error updating project:", error);
    return c.json({ message: "Failed to update project" }, 400);
  }
});

projectsRoutes.post("/api/projects/:id/set-default", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const project = await storage.getProject(id);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }

    const userId = c.get("user")!.claims.sub;
    if (project.ownerId !== userId) {
      return c.json({ message: "Unauthorized to update this project" }, 403);
    }

    await storage.setDefaultProject(project.addressId, project.id);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error setting default project:", error);
    return c.json({ message: "Failed to set default project" }, 400);
  }
});

projectsRoutes.delete("/api/projects/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    // Collected first: once the project is gone nothing records whose the files were.
    const keys = await collectOwnedAssetKeys({ projectIds: [id] });
    await storage.deleteProject(id);
    await purgeAssetKeys(keys);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting project:", error);
    return c.json({ message: "Failed to delete project" }, 400);
  }
});

projectsRoutes.post("/api/projects/:id/archive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const project = await storage.getProject(id);
    if (!project) {
      return c.json({ message: "Project not found" }, 404);
    }
    await archiveProject(id);
    return c.json(await storage.getProject(id));
  } catch (error) {
    console.error("Error archiving project:", error);
    return c.json({ message: "Failed to archive project" }, 500);
  }
});

projectsRoutes.post("/api/projects/:id/unarchive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    await unarchiveProject(id);
    return c.json(await storage.getProject(id));
  } catch (error) {
    if (error instanceof EntitlementLimitError || error instanceof NotFoundError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error unarchiving project:", error);
    return c.json({ message: "Failed to unarchive project" }, 500);
  }
});

projectsRoutes.patch("/api/projects/:id/visibility", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const body = await readJsonBody(c);
    const { isPublic } = body ?? {};

    const existing = await storage.getProject(id);
    if (!existing) {
      return c.json({ message: "Project not found" }, 404);
    }
    if (existing.isArchived) {
      return c.json({ message: "This project is archived and can't be published. Unarchive it first." }, 409);
    }
    const publishingShowcase = isPublic === true && !existing.isPublic;

    const project = publishingShowcase
      ? await withEntitlementLock(async () => {
          const showcaseLimit = await checkPublicShowcaseLimit();
          if (!showcaseLimit.allowed) {
            throw new EntitlementLimitError(entitlementMessages.maxPublicShowcases(showcaseLimit.limit));
          }
          return storage.updateProject(id, { isPublic });
        })
      : await storage.updateProject(id, { isPublic });

    if (publishingShowcase) {
      await ensureAddressPublic(existing.addressId);
      await autoPublishIfEnabled(id, c.get("user")!.claims.sub);
    }

    return c.json(project);
  } catch (error) {
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error updating project visibility:", error);
    return c.json({ message: "Failed to update project visibility" }, 400);
  }
});

// Visibility settings routes
projectsRoutes.get("/api/projects/:projectId/visibility-settings", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const settings = await storage.getVisibilitySettings(projectId);
    if (!settings) {
      return c.json({
        projectId,
        defaultNewItemsPublic: false,
        showPricesPublic: true,
        showProgressPublic: true,
        showDatesPublic: true,
        showPhasesPublic: true,
        showTasksPublic: true,
        showIdeasPublic: true,
        showVendorsPublic: false,
        showCostItemsPublic: false,
        showFloorplanPublic: true,
        showFooterPublic: true,
        heroDisplayMode: "static",
        footerContactEmail: null,
        footerInstagramUrl: null,
        footerPinterestUrl: null,
      });
    }
    return c.json(settings);
  } catch (error) {
    console.error("Error fetching visibility settings:", error);
    return c.json({ message: "Failed to fetch visibility settings" }, 500);
  }
});

projectsRoutes.put("/api/projects/:projectId/visibility-settings", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const current = await storage.getVisibilitySettings(projectId);
    const body = await readJsonBody(c);
    const data = insertProjectVisibilitySettingsSchema.parse({
      ...(current ?? {}),
      projectId,
      ...body,
    });
    const settings = await storage.upsertVisibilitySettings(data);
    return c.json(settings);
  } catch (error) {
    console.error("Error updating visibility settings:", error);
    return c.json({ message: "Failed to update visibility settings" }, 400);
  }
});

projectsRoutes.get("/api/showcase/:projectId/visibility-settings", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [latest] = await (db as any)
      .select({ visibilitySettings: publishedVersions.visibilitySettings })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    return c.json(projectPublicSettings(latest?.visibilitySettings));
  } catch (error) {
    console.error("Error fetching public showcase settings:", error);
    return c.json({ message: "Failed to fetch showcase settings" }, 500);
  }
});

projectsRoutes.get("/api/showcase/:projectId/vendors", async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const [latest] = await (db as any)
      .select({ visibilitySettings: publishedVersions.visibilitySettings })
      .from(publishedVersions)
      .innerJoin(projects, eq(projects.id, publishedVersions.projectId))
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true)))
      .limit(1);
    const settings = projectPublicSettings(latest?.visibilitySettings);
    if (settings.showVendorsPublic !== true) return c.json([]);
    const vendors = await storage.getVendorsByProjectId(projectId);
    return c.json(
      vendors.map(({ id, businessName, contactName, email, phone, website, logoUrl, description }) => ({
        id,
        businessName,
        contactName,
        email,
        phone,
        website,
        logoUrl,
        description,
      })),
    );
  } catch (error) {
    console.error("Error fetching public vendors:", error);
    return c.json({ message: "Failed to fetch public vendors" }, 500);
  }
});

// Phase visibility override routes
projectsRoutes.get("/api/phases/:phaseId/visibility-override", requireAuth, async (c) => {
  try {
    const override = await storage.getPhaseVisibilityOverride(c.req.param("phaseId"));
    return c.json(override || null);
  } catch (error) {
    console.error("Error fetching phase visibility override:", error);
    return c.json({ message: "Failed to fetch visibility override" }, 500);
  }
});

projectsRoutes.put("/api/phases/:phaseId/visibility-override", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertPhaseVisibilityOverrideSchema.parse({
      phaseId: c.req.param("phaseId"),
      ...body,
    });
    const override = await storage.upsertPhaseVisibilityOverride(data);
    return c.json(override);
  } catch (error) {
    console.error("Error updating phase visibility override:", error);
    return c.json({ message: "Failed to update visibility override" }, 400);
  }
});

projectsRoutes.delete("/api/phases/:phaseId/visibility-override", requireAuth, async (c) => {
  try {
    await storage.deletePhaseVisibilityOverride(c.req.param("phaseId"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting phase visibility override:", error);
    return c.json({ message: "Failed to delete visibility override" }, 500);
  }
});

// Idea visibility override routes
projectsRoutes.get("/api/ideas/:ideaId/visibility-override", requireAuth, async (c) => {
  try {
    const override = await storage.getIdeaVisibilityOverride(c.req.param("ideaId"));
    return c.json(override || null);
  } catch (error) {
    console.error("Error fetching idea visibility override:", error);
    return c.json({ message: "Failed to fetch visibility override" }, 500);
  }
});

projectsRoutes.put("/api/ideas/:ideaId/visibility-override", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertIdeaVisibilityOverrideSchema.parse({
      ideaId: c.req.param("ideaId"),
      ...body,
    });
    const override = await storage.upsertIdeaVisibilityOverride(data);
    return c.json(override);
  } catch (error) {
    console.error("Error updating idea visibility override:", error);
    return c.json({ message: "Failed to update visibility override" }, 400);
  }
});

projectsRoutes.delete("/api/ideas/:ideaId/visibility-override", requireAuth, async (c) => {
  try {
    await storage.deleteIdeaVisibilityOverride(c.req.param("ideaId"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting idea visibility override:", error);
    return c.json({ message: "Failed to delete visibility override" }, 500);
  }
});

projectsRoutes.get("/api/tasks/:taskId/visibility-override", requireAuth, async (c) => {
  try {
    return c.json((await storage.getTaskVisibilityOverride(c.req.param("taskId"))) ?? null);
  } catch (error) {
    console.error("Error fetching task visibility override:", error);
    return c.json({ message: "Failed to fetch visibility override" }, 500);
  }
});

projectsRoutes.put("/api/tasks/:taskId/visibility-override", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertTaskVisibilityOverrideSchema.parse({ taskId: c.req.param("taskId"), ...body });
    return c.json(await storage.upsertTaskVisibilityOverride(data));
  } catch (error) {
    console.error("Error updating task visibility override:", error);
    return c.json({ message: "Failed to update visibility override" }, 400);
  }
});

projectsRoutes.delete("/api/tasks/:taskId/visibility-override", requireAuth, async (c) => {
  try {
    await storage.deleteTaskVisibilityOverride(c.req.param("taskId"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting task visibility override:", error);
    return c.json({ message: "Failed to delete visibility override" }, 500);
  }
});

// Batch routes to get all overrides for a project
projectsRoutes.get("/api/projects/:projectId/phase-visibility-overrides", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const overrides = await (db as any)
      .select()
      .from(phaseVisibilityOverrides)
      .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
      .where(eq(phases.projectId, projectId));
    return c.json(overrides.map((o: any) => o.phase_visibility_overrides));
  } catch (error) {
    console.error("Error fetching phase visibility overrides:", error);
    return c.json({ message: "Failed to fetch phase visibility overrides" }, 500);
  }
});

projectsRoutes.get("/api/projects/:projectId/idea-visibility-overrides", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const overrides = await (db as any)
      .select()
      .from(ideaVisibilityOverrides)
      .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
      .where(eq(ideas.projectId, projectId));
    return c.json(overrides.map((o: any) => o.idea_visibility_overrides));
  } catch (error) {
    console.error("Error fetching idea visibility overrides:", error);
    return c.json({ message: "Failed to fetch idea visibility overrides" }, 500);
  }
});

projectsRoutes.get("/api/projects/:projectId/task-visibility-overrides", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const overrides = await (db as any)
      .select()
      .from(taskVisibilityOverrides)
      .innerJoin(tasks, eq(taskVisibilityOverrides.taskId, tasks.id))
      .where(eq(tasks.projectId, projectId));
    return c.json(overrides.map((o: any) => o.task_visibility_overrides));
  } catch (error) {
    console.error("Error fetching task visibility overrides:", error);
    return c.json({ message: "Failed to fetch task visibility overrides" }, 500);
  }
});

// Published version routes
projectsRoutes.get("/api/projects/:projectId/published-versions", requireAuth, async (c) => {
  try {
    const versions = await storage.getPublishedVersions(c.req.param("projectId"));
    return c.json(versions);
  } catch (error) {
    console.error("Error fetching published versions:", error);
    return c.json({ message: "Failed to fetch published versions" }, 500);
  }
});

projectsRoutes.get("/api/projects/:projectId/published-versions/latest", requireAuth, async (c) => {
  try {
    const version = await storage.getLatestPublishedVersion(c.req.param("projectId"));
    return c.json(version || null);
  } catch (error) {
    console.error("Error fetching latest published version:", error);
    return c.json({ message: "Failed to fetch latest published version" }, 500);
  }
});

projectsRoutes.get("/api/projects/:projectId/changes-summary", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");

    const currentPhases = await storage.getPhasesByProjectId(projectId);
    const currentIdeas = await storage.getIdeasByProjectId(projectId);
    const currentSettings = await storage.getVisibilitySettings(projectId);

    const latestVersion = await storage.getLatestPublishedVersion(projectId);

    if (!latestVersion) {
      const publicPhases = currentPhases.filter((p) => p.isPublic);
      const publicIdeas = currentIdeas.filter((i) => i.isPublic);

      return c.json({
        isFirstPublish: true,
        changes: [
          ...publicPhases.map((p) => ({ type: "phase", action: "added", id: p.id, name: p.name, item: p })),
          ...publicIdeas.map((i) => ({ type: "idea", action: "added", id: i.id, name: i.title, item: i })),
        ],
        totalChanges: Math.max(1, publicPhases.length + publicIdeas.length),
      });
    }

    const publishedPhases = latestVersion.phases as any[];
    const publishedIdeas = latestVersion.ideas as any[];
    const publishedSettings = latestVersion.visibilitySettings;
    const currentSnapshot = await capturePublicSnapshotSources(projectId);
    const contentChanged = Object.entries({
      projectSnapshot: currentSnapshot.project,
      phases: currentSnapshot.phases,
      tasks: currentSnapshot.tasks,
      ideas: currentSnapshot.ideas,
      visibilitySettings: currentSnapshot.settings || {},
      costItems: currentSnapshot.costItems,
      taskCosts: currentSnapshot.taskCosts,
      taskPhotos: currentSnapshot.taskPhotos,
      featuredItems: currentSnapshot.featuredItems,
      floorplanRooms: currentSnapshot.floorplanRooms,
    }).some(([key, value]) => JSON.stringify(value) !== JSON.stringify((latestVersion as any)[key]));

    const newPhases = currentPhases.filter(
      (p) => p.isPublic && !publishedPhases?.some((pp: any) => pp.id === p.id && pp.isPublic),
    );
    const removedPhases =
      publishedPhases?.filter((pp: any) => pp.isPublic && !currentPhases.some((p) => p.id === pp.id && p.isPublic)) || [];

    const newIdeas = currentIdeas.filter(
      (i) => i.isPublic && !publishedIdeas?.some((pi: any) => pi.id === i.id && pi.isPublic),
    );
    const removedIdeas =
      publishedIdeas?.filter((pi: any) => pi.isPublic && !currentIdeas.some((i) => i.id === pi.id && i.isPublic)) || [];

    const changes = [
      ...newPhases.map((p) => ({ type: "phase" as const, action: "added" as const, id: p.id, name: p.name, item: p })),
      ...removedPhases.map((p: any) => ({ type: "phase" as const, action: "removed" as const, id: p.id, name: p.name, item: p })),
      ...newIdeas.map((i) => ({ type: "idea" as const, action: "added" as const, id: i.id, name: i.title, item: i })),
      ...removedIdeas.map((i: any) => ({ type: "idea" as const, action: "removed" as const, id: i.id, name: i.title, item: i })),
    ];

    return c.json({
      isFirstPublish: false,
      changes,
      newPhases,
      removedPhases,
      newIdeas,
      removedIdeas,
      settingsChanged: JSON.stringify(currentSettings) !== JSON.stringify(publishedSettings),
      totalChanges: newPhases.length + removedPhases.length + newIdeas.length + removedIdeas.length + (contentChanged ? 1 : 0),
    });
  } catch (error) {
    console.error("Error getting changes summary:", error);
    return c.json({ message: "Failed to get changes summary" }, 500);
  }
});

projectsRoutes.post("/api/projects/:projectId/publish", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const body = await readJsonBody(c);
    const { description } = body ?? {};

    const project = await storage.getProject(projectId);
    if (project?.isPublic) await ensureAddressPublic(project.addressId);
    return c.json(await publishProjectVersion(projectId, c.get("user")!.claims.sub, description));
  } catch (error) {
    console.error("Error publishing version:", error);
    return c.json({ message: "Failed to publish version" }, 500);
  }
});

projectsRoutes.post("/api/projects/:projectId/snapshot", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const body = await readJsonBody(c);
    const { description } = body ?? {};

    const snapshotSources = await capturePublicSnapshotSources(projectId);
    const { phases: currentPhases, tasks: currentTasks, ideas: currentIdeas, settings } = snapshotSources;
    const phaseOverrides = await (db as any)
      .select()
      .from(phaseVisibilityOverrides)
      .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
      .where(eq(phases.projectId, projectId));
    const taskOverrides = await (db as any)
      .select()
      .from(taskVisibilityOverrides)
      .innerJoin(tasks, eq(taskVisibilityOverrides.taskId, tasks.id))
      .where(eq(tasks.projectId, projectId));
    const ideaOverrides = await (db as any)
      .select()
      .from(ideaVisibilityOverrides)
      .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
      .where(eq(ideas.projectId, projectId));

    const latestVersion = await storage.getLatestPublishedVersion(projectId);
    const versionNumber = (latestVersion?.versionNumber || 0) + 1;

    const version = await storage.createPublishedVersion({
      projectId,
      versionNumber,
      description,
      publishedBy: c.get("user")!.claims.sub,
      isSnapshot: true,
      isLatestPublished: false,
      label: description || `Snapshot ${versionNumber}`,
      phases: currentPhases,
      tasks: currentTasks,
      ideas: currentIdeas,
      visibilitySettings: settings || {},
      phaseOverrides: phaseOverrides.map((o: any) => o.phase_visibility_overrides),
      taskOverrides: taskOverrides.map((o: any) => o.task_visibility_overrides),
      ideaOverrides: ideaOverrides.map((o: any) => o.idea_visibility_overrides),
      projectSnapshot: snapshotSources.project,
      costItems: snapshotSources.costItems,
      taskCosts: snapshotSources.taskCosts,
      featuredItems: snapshotSources.featuredItems,
      taskPhotos: snapshotSources.taskPhotos,
      floorplanRooms: snapshotSources.floorplanRooms,
    });

    return c.json(version);
  } catch (error) {
    console.error("Error creating snapshot:", error);
    return c.json({ message: "Failed to create snapshot" }, 500);
  }
});

projectsRoutes.post("/api/projects/:projectId/rollback/:versionId", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const versionId = c.req.param("versionId");

    const versions = await storage.getPublishedVersions(projectId);
    const targetVersion = versions.find((v) => v.id === versionId);

    if (!targetVersion) {
      return c.json({ message: "Version not found" }, 404);
    }

    const snapshotPhases = targetVersion.phases as any[];
    const snapshotIdeas = targetVersion.ideas as any[];
    const snapshotSettings = targetVersion.visibilitySettings as any;

    const currentPhases = await storage.getPhasesByProjectId(projectId);
    for (const phase of currentPhases) {
      const versionPhase = snapshotPhases.find((p: any) => p.id === phase.id);
      await storage.updatePhase(phase.id, { isPublic: versionPhase?.isPublic || false });
    }

    const currentIdeas = await storage.getIdeasByProjectId(projectId);
    for (const idea of currentIdeas) {
      const versionIdea = snapshotIdeas.find((i: any) => i.id === idea.id);
      await storage.updateIdea(idea.id, { isPublic: versionIdea?.isPublic || false });
    }

    if (snapshotSettings) {
      const { createdAt, updatedAt, id, ...settingsToRestore } = snapshotSettings;
      await storage.upsertVisibilitySettings({ ...settingsToRestore, projectId });
    }

    await (db as any).update(publishedVersions).set({ isLatestPublished: false }).where(eq(publishedVersions.projectId, projectId));
    await (db as any).update(publishedVersions).set({ isLatestPublished: true }).where(eq(publishedVersions.id, versionId));

    return c.json({ success: true, version: targetVersion });
  } catch (error) {
    console.error("Error rolling back version:", error);
    return c.json({ message: "Failed to rollback version" }, 500);
  }
});

// Draft snapshot routes
projectsRoutes.get("/api/projects/:projectId/draft-snapshots", requireAuth, async (c) => {
  try {
    const snapshots = await storage.getDraftSnapshots(c.req.param("projectId"));
    return c.json(snapshots);
  } catch (error) {
    console.error("Error fetching draft snapshots:", error);
    return c.json({ message: "Failed to fetch draft snapshots" }, 500);
  }
});

projectsRoutes.post("/api/projects/:projectId/draft-snapshots", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const body = await readJsonBody(c);
    const { name, description } = body ?? {};

    const currentPhases = await storage.getPhasesByProjectId(projectId);
    const currentIdeas = await storage.getIdeasByProjectId(projectId);
    const settings = await storage.getVisibilitySettings(projectId);
    const phaseOverrides = await (db as any)
      .select()
      .from(phaseVisibilityOverrides)
      .innerJoin(phases, eq(phaseVisibilityOverrides.phaseId, phases.id))
      .where(eq(phases.projectId, projectId));
    const ideaOverrides = await (db as any)
      .select()
      .from(ideaVisibilityOverrides)
      .innerJoin(ideas, eq(ideaVisibilityOverrides.ideaId, ideas.id))
      .where(eq(ideas.projectId, projectId));

    const snapshot = {
      phases: currentPhases.filter((p) => p.isPublic),
      ideas: currentIdeas.filter((i) => i.isPublic),
      settings,
      phaseOverrides: phaseOverrides.map((o: any) => o.phase_visibility_overrides),
      ideaOverrides: ideaOverrides.map((o: any) => o.idea_visibility_overrides),
    };

    const draft = await storage.createDraftSnapshot({
      projectId,
      name,
      description,
      savedBy: c.get("user")!.claims.sub,
      snapshot,
    });

    return c.json(draft);
  } catch (error) {
    console.error("Error creating draft snapshot:", error);
    return c.json({ message: "Failed to create draft snapshot" }, 500);
  }
});

projectsRoutes.delete("/api/projects/:projectId/draft-snapshots/:snapshotId", requireAuth, async (c) => {
  try {
    await storage.deleteDraftSnapshot(c.req.param("snapshotId"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting draft snapshot:", error);
    return c.json({ message: "Failed to delete draft snapshot" }, 500);
  }
});

export default projectsRoutes;
