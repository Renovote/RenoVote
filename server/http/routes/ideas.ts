import { Hono } from "hono";
import { storage } from "../../storage";
import { insertIdeaSchema, insertVoteSchema } from "@database/schema";
import { removeManagedAssets, storeUploadedAsset } from "../../services/assets";
import {
  checkItemsPerProjectLimit,
  checkStorageLimit,
  entitlementMessages,
  EntitlementLimitError,
  withEntitlementLock,
} from "../../entitlements";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { toUploadedFile, type UploadedFile } from "../lib/multipart";
import { archiveIdea, NotFoundError, unarchiveIdea } from "../../services/archive";
import { canAccessProject } from "../../services/project-access";
import { storeMediaAsset, validateMediaUrl } from "../../services/media";
import { bodyLimit } from "hono/body-limit";
import { MAX_VIDEO_UPLOAD_BYTES } from "../../config/runtime";
import { cleanupShowcaseVideos } from "../../services/showcase-video";
import { isVideoUrl } from "../../../contracts/media";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

// The client sends plain JSON for simple field edits (e.g. IdeaCard.tsx) and
// multipart/form-data only when actually attaching new photos
// (IdeaPhotos.tsx) — both need to work on the same PATCH route, mirroring
// how Express handled it (express.json() populated req.body for JSON
// requests; multer only ever touched multipart ones).
async function readIdeaForm(c: import("hono").Context): Promise<Record<string, unknown>> {
  const contentType = c.req.header("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return (await c.req.json()) ?? {};
    } catch {
      return {};
    }
  }
  return c.req.parseBody({ all: true });
}

async function readUploadedImages(form: Record<string, unknown>): Promise<UploadedFile[]> {
  const raw = form.images;
  const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  const files = await Promise.all(values.map(toUploadedFile));
  return files.filter((file): file is UploadedFile => file !== null);
}

async function withVotes<T extends { id: string }>(items: T[]): Promise<Array<T & { votes: number }>> {
  return Promise.all(
    items.map(async (idea) => {
      const votes = await storage.getVotesByIdeaId(idea.id);
      const totalVotes = votes.reduce((sum, vote) => sum + vote.value, 0);
      return { ...idea, votes: totalVotes };
    }),
  );
}

// Routes keyed by an idea/phase/task id resolve the owning project here; the
// /api/projects/:projectId/* middleware doesn't cover them.
async function canUseProject(c: import("hono").Context<{ Variables: AuthVariables }>, projectId: string | undefined, write: boolean, allowWhenArchived = false) {
  return Boolean(projectId) && canAccessProject(projectId!, c.get("user")!.claims.sub, write, { allowWhenArchived });
}
const ideaDenied = (c: import("hono").Context) => c.json({ message: "Idea access denied" }, 403);

const ideasRoutes = new Hono<{ Variables: AuthVariables }>();
ideasRoutes.use("/api/ideas/*", bodyLimit({ maxSize: MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024 }));
ideasRoutes.use("/api/ideas", bodyLimit({ maxSize: MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024 }));

ideasRoutes.get("/api/tasks/:taskId/ideas", requireAuth, async (c) => {
  try {
    const task = await storage.getTask(c.req.param("taskId"));
    if (!(await canUseProject(c, task?.projectId, false))) return ideaDenied(c);
    const ideas = await storage.getIdeasByTaskId(c.req.param("taskId"));
    return c.json(await withVotes(ideas));
  } catch (error) {
    console.error("Error fetching task ideas:", error);
    return c.json({ message: "Failed to fetch task ideas" }, 500);
  }
});

ideasRoutes.get("/api/projects/:projectId/ideas", requireAuth, async (c) => {
  try {
    const ideas = await storage.getIdeasByProjectId(c.req.param("projectId"));
    return c.json(await withVotes(ideas));
  } catch (error) {
    console.error("Error fetching ideas:", error);
    return c.json({ message: "Failed to fetch ideas" }, 500);
  }
});

ideasRoutes.get("/api/projects/:projectId/verified-ideas", requireAuth, async (c) => {
  try {
    const ideas = await storage.getVerifiedIdeasByProjectId(c.req.param("projectId"));
    return c.json(await withVotes(ideas));
  } catch (error) {
    console.error("Error fetching verified ideas:", error);
    return c.json({ message: "Failed to fetch verified ideas" }, 500);
  }
});

ideasRoutes.post("/api/ideas", requireAuth, async (c) => {
  const newUploads: string[] = [];
  try {
    const userId = c.get("user")!.claims.sub;
    const form = await c.req.parseBody({ all: true });

    if (typeof form.projectId !== "string" || !(await canUseProject(c, form.projectId, true))) {
      return ideaDenied(c);
    }
    {
      const project = await storage.getProject(form.projectId);
      if (project?.isArchived) {
        return c.json({ message: "This project is archived and can't accept new ideas. Unarchive it first." }, 409);
      }
    }

    const imageUrls: string[] = [];
    if (typeof form.imageUrls === "string") {
      const links: unknown = JSON.parse(form.imageUrls);
      if (!Array.isArray(links) || links.length > 5 || links.some(url => typeof url !== "string")) throw new Error("Choose up to five media links");
      imageUrls.push(...await Promise.all(links.map(url => validateMediaUrl(url, form.projectId as string))));
    }

    if (typeof form.imageUrl === "string" && form.imageUrl) {
      imageUrls.push(await validateMediaUrl(form.imageUrl, form.projectId));
    }

    const uploadedFiles = await readUploadedImages(form);
    if (imageUrls.length + uploadedFiles.length > 5) throw new Error("Choose up to five photos or videos.");
    if (uploadedFiles.length > 0) {
      const totalBytes = uploadedFiles.reduce((sum, file) => sum + file.size, 0);
      const storageLimit = await checkStorageLimit(totalBytes);
      if (!storageLimit.allowed) {
        return c.json({ message: entitlementMessages.storageBytes(storageLimit.limit) }, 403);
      }
      for (const file of uploadedFiles) {
        const { url } = await storeMediaAsset("ideas", file, {
          projectId: form.projectId as string | undefined,
          uploadedBy: userId,
        });
        imageUrls.push(url);
        newUploads.push(url);
      }
    }

    const data = insertIdeaSchema.parse({
      ...form,
      rooms: typeof form.rooms === "string" ? JSON.parse(form.rooms) : [],
      imageUrls: imageUrls.length > 0 ? imageUrls : null,
      createdById: userId,
    });

    if (data.isPublic === undefined && data.projectId) {
      const visibilitySettings = await storage.getVisibilitySettings(data.projectId);
      if (visibilitySettings) {
        data.isPublic = visibilitySettings.defaultNewItemsPublic;
      }
    }

    const idea = await withEntitlementLock(async () => {
      const itemLimit = await checkItemsPerProjectLimit(data.projectId);
      if (!itemLimit.allowed) {
        throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(itemLimit.limit));
      }
      return storage.createIdea(data);
    });

    return c.json(idea);
  } catch (error) {
    if (newUploads.length) await removeManagedAssets(newUploads);
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error creating idea:", error);
    return c.json({ message: "Failed to create idea" }, 400);
  }
});

ideasRoutes.patch("/api/ideas/:id", requireAuth, async (c) => {
  const newUploads: string[] = [];
  try {
    const id = c.req.param("id");
    const existingIdea = await storage.getIdea(id);
    if (!existingIdea) {
      return c.json({ message: "Idea not found" }, 404);
    }
    if (!(await canUseProject(c, existingIdea.projectId, true))) return ideaDenied(c);
    if (existingIdea.isArchived) {
      return c.json({ message: "This idea is archived and can't be edited. Unarchive it first." }, 409);
    }
    const form = await readIdeaForm(c);
    const updateData: any = { ...form };

    let imageUrls: string[] = [];
    if (updateData.existingImageUrls && typeof updateData.existingImageUrls === "string") {
      try {
        imageUrls = JSON.parse(updateData.existingImageUrls);
      } catch {
        imageUrls = [];
      }
    }

    if (updateData.imageUrl) {
      imageUrls.push(updateData.imageUrl);
    }

    const uploadedFiles = await readUploadedImages(form);
    if (Object.hasOwn(updateData, "imageUrls")) imageUrls = updateData.imageUrls ?? [];
    if (!Array.isArray(imageUrls) || imageUrls.some(url => typeof url !== "string") || imageUrls.length + uploadedFiles.length > 5) throw new Error("Choose up to five photos or videos.");
    imageUrls = await Promise.all(imageUrls.map(url => validateMediaUrl(url, existingIdea.projectId, existingIdea.imageUrls ?? [])));
    if (uploadedFiles.length > 0) {
      const totalBytes = uploadedFiles.reduce((sum, file) => sum + file.size, 0);
      const storageLimit = await checkStorageLimit(totalBytes);
      if (!storageLimit.allowed) {
        return c.json({ message: entitlementMessages.storageBytes(storageLimit.limit) }, 403);
      }
      for (const file of uploadedFiles) {
        const { url } = await storeMediaAsset("ideas", file, {
          projectId: existingIdea?.projectId,
          uploadedBy: c.get("user")?.claims.sub,
        });
        imageUrls.push(url);
        newUploads.push(url);
      }
    }

    if (imageUrls.length > 0 || Object.hasOwn(updateData, "existingImageUrls")) {
      updateData.imageUrls = imageUrls;
    }
    // These come through as strings/Files from multipart form data, so they
    // need the same coercion multer + Express gave req.body for free.
    delete updateData.images;
    delete updateData.existingImageUrls;
    delete updateData.imageUrl;

    if (updateData.rooms && typeof updateData.rooms === "string") {
      updateData.rooms = JSON.parse(updateData.rooms);
    }
    if (updateData.isPublic !== undefined) {
      updateData.isPublic = updateData.isPublic === "true" || updateData.isPublic === true;
    }
    if (updateData.verified !== undefined) {
      updateData.verified = updateData.verified === "true" || updateData.verified === true;
    }
    if (updateData.estimatedCost !== undefined && updateData.estimatedCost !== "") {
      updateData.estimatedCost = updateData.estimatedCost.toString();
    }
    if (updateData.actualCost !== undefined && updateData.actualCost !== "") {
      updateData.actualCost = updateData.actualCost.toString();
    }

    if (updateData.startDate && typeof updateData.startDate === "string") {
      updateData.startDate = updateData.startDate ? new Date(updateData.startDate) : null;
    }
    if (updateData.endDate && typeof updateData.endDate === "string") {
      updateData.endDate = updateData.endDate ? new Date(updateData.endDate) : null;
    }

    const data = insertIdeaSchema.partial().omit({ projectId: true, createdById: true }).parse(updateData);
    if (data.imageUrls) data.imageUrls = await Promise.all(data.imageUrls.map(url => validateMediaUrl(url, existingIdea.projectId, existingIdea.imageUrls ?? [])));
    const idea = await storage.updateIdea(id, data);
    if (data.imageUrls) await cleanupShowcaseVideos(existingIdea.projectId, existingIdea.imageUrls ?? []).catch(error => console.error("Unused media cleanup failed", error));
    return c.json(idea);
  } catch (error) {
    if (newUploads.length) await removeManagedAssets(newUploads);
    if (error instanceof EntitlementLimitError) return c.json({ message: error.message }, error.status);
    console.error("Error updating idea:", error);
    return c.json({ message: "Failed to update idea" }, 400);
  }
});

ideasRoutes.delete("/api/ideas/:id", requireAuth, async (c) => {
  try {
    const idea = await storage.getIdea(c.req.param("id"));
    if (!idea) {
      return c.json({ message: "Idea not found" }, 404);
    }
    if (!(await canUseProject(c, idea.projectId, true))) return ideaDenied(c);
    const rollbackAssets = await removeManagedAssets((idea.imageUrls ?? []).filter(url => !isVideoUrl(url)));
    try {
      await storage.deleteIdea(idea.id);
    } catch (error) {
      await rollbackAssets();
      throw error;
    }
    await cleanupShowcaseVideos(idea.projectId, idea.imageUrls ?? []).catch(error => console.error("Unused media cleanup failed", error));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting idea:", error);
    return c.json({ message: "Failed to delete idea" }, 400);
  }
});

ideasRoutes.patch("/api/ideas/:id/visibility", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const existing = await storage.getIdea(id);
    if (!existing) {
      return c.json({ message: "Idea not found" }, 404);
    }
    if (!(await canUseProject(c, existing.projectId, true))) return ideaDenied(c);
    if (existing.isArchived) {
      return c.json({ message: "This idea is archived and can't be published. Unarchive it first." }, 409);
    }
    const body = await readJsonBody(c);
    const { isPublic } = body ?? {};
    const idea = await storage.updateIdea(id, { isPublic });
    return c.json(idea);
  } catch (error) {
    console.error("Error updating idea visibility:", error);
    return c.json({ message: "Failed to update idea visibility" }, 400);
  }
});

ideasRoutes.post("/api/ideas/:id/archive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const idea = await storage.getIdea(id);
    if (!idea) {
      return c.json({ message: "Idea not found" }, 404);
    }
    if (!(await canUseProject(c, idea.projectId, true, true))) return ideaDenied(c);
    await archiveIdea(id);
    return c.json(await storage.getIdea(id));
  } catch (error) {
    console.error("Error archiving idea:", error);
    return c.json({ message: "Failed to archive idea" }, 500);
  }
});

ideasRoutes.post("/api/ideas/:id/unarchive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const existing = await storage.getIdea(id);
    if (existing && !(await canUseProject(c, existing.projectId, true, true))) return ideaDenied(c);
    await unarchiveIdea(id);
    return c.json(await storage.getIdea(id));
  } catch (error) {
    if (error instanceof EntitlementLimitError || error instanceof NotFoundError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error unarchiving idea:", error);
    return c.json({ message: "Failed to unarchive idea" }, 500);
  }
});

ideasRoutes.get("/api/phases/:phaseId/ideas", requireAuth, async (c) => {
  try {
    const phase = await storage.getPhase(c.req.param("phaseId"));
    if (!(await canUseProject(c, phase?.projectId, false))) return ideaDenied(c);
    const ideas = await storage.getIdeasByPhaseId(c.req.param("phaseId"));
    return c.json(ideas);
  } catch (error) {
    console.error("Error fetching ideas by phase:", error);
    return c.json({ message: "Failed to fetch ideas" }, 500);
  }
});

ideasRoutes.post("/api/phases/:phaseId/ideas/bulk-visibility", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const { isPublic } = body ?? {};
    const phase = await storage.getPhase(c.req.param("phaseId"));
    if (!(await canUseProject(c, phase?.projectId, true))) return ideaDenied(c);
    const ideas = await storage.getIdeasByPhaseId(c.req.param("phaseId"));

    const updatedIdeas = await Promise.all(ideas.map((idea) => storage.updateIdea(idea.id, { isPublic })));

    return c.json(updatedIdeas);
  } catch (error) {
    console.error("Error bulk updating ideas visibility:", error);
    return c.json({ message: "Failed to update ideas visibility" }, 400);
  }
});

// Vote routes
ideasRoutes.post("/api/votes", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const body = await readJsonBody(c);
    const idea = await storage.getIdea(String(body.ideaId));
    if (!idea) return c.json({ message: "Idea not found" }, 404);
    if (!(await canUseProject(c, idea.projectId, false))) return ideaDenied(c);
    if (idea.isArchived) {
      return c.json({ message: "This idea is archived" }, 409);
    }
    if (["approved", "rejected"].includes(String(idea.status).toLowerCase())) {
      return c.json({ message: "Voting is closed for this idea" }, 409);
    }
    const data = insertVoteSchema.parse({ ...body, userId });
    const vote = await storage.upsertVote(data);
    return c.json(vote);
  } catch (error) {
    console.error("Error creating vote:", error);
    return c.json({ message: "Failed to create vote" }, 400);
  }
});

ideasRoutes.delete("/api/votes/:ideaId", requireAuth, async (c) => {
  try {
    const userId = c.get("user")!.claims.sub;
    const ideaId = c.req.param("ideaId");
    const idea = await storage.getIdea(ideaId);
    if (!idea) return c.json({ message: "Idea not found" }, 404);
    if (!(await canUseProject(c, idea.projectId, false))) return ideaDenied(c);
    if (["approved", "rejected"].includes(String(idea.status).toLowerCase())) {
      return c.json({ message: "Voting is closed for this idea" }, 409);
    }
    await storage.deleteVote(ideaId, userId);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting vote:", error);
    return c.json({ message: "Failed to delete vote" }, 400);
  }
});

export default ideasRoutes;
