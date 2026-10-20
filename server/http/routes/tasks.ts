import { Hono } from "hono";
import { storage } from "../../storage";
import {
  insertTaskSchema,
  insertTaskRoomSchema,
  insertTaskPhotoSchema,
  insertTaskCostSchema,
} from "@database/schema";
import { canAccessProject } from "../../services/project-access";
import { removeManagedAssets, storeUploadedAsset } from "../../services/assets";
import { storeMediaAsset, validateMediaUrl } from "../../services/media";
import { bodyLimit } from "hono/body-limit";
import { MAX_VIDEO_UPLOAD_BYTES } from "../../config/runtime";
import { cleanupShowcaseVideos } from "../../services/showcase-video";
import { isVideoUrl } from "../../../contracts/media";
import {
  checkItemsPerProjectLimit,
  checkStorageLimit,
  entitlementMessages,
  EntitlementLimitError,
  withEntitlementLock,
} from "../../entitlements";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { toUploadedFile } from "../lib/multipart";
import { archiveTask, NotFoundError, unarchiveTask } from "../../services/archive";

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

type TaskContext = import("hono").Context<{ Variables: AuthVariables }>;

// The /api/projects/:projectId/* middleware only covers project-scoped paths;
// every route keyed by a task/photo/cost id resolves its project here instead.
async function canUseProject(c: TaskContext, projectId: string | undefined, write: boolean, allowWhenArchived = false) {
  return Boolean(projectId) && canAccessProject(projectId!, c.get("user")!.claims.sub, write, { allowWhenArchived });
}
const taskDenied = (c: TaskContext) => c.json({ message: "Task access denied" }, 403);

const tasksRoutes = new Hono<{ Variables: AuthVariables }>();

tasksRoutes.get("/api/projects/:projectId/tasks", requireAuth, async (c) => {
  try {
    const tasksList = await storage.getTasksByProjectId(c.req.param("projectId"));
    return c.json(tasksList);
  } catch (error) {
    console.error("Error fetching tasks:", error);
    return c.json({ message: "Failed to fetch tasks" }, 500);
  }
});

tasksRoutes.get("/api/phases/:phaseId/tasks", requireAuth, async (c) => {
  try {
    const phase = await storage.getPhase(c.req.param("phaseId"));
    if (!(await canUseProject(c, phase?.projectId, false))) return taskDenied(c);
    const tasksList = await storage.getTasksByPhaseId(c.req.param("phaseId"));
    return c.json(tasksList);
  } catch (error) {
    console.error("Error fetching tasks:", error);
    return c.json({ message: "Failed to fetch tasks" }, 500);
  }
});

tasksRoutes.get("/api/tasks/:id", requireAuth, async (c) => {
  try {
    const task = await storage.getTask(c.req.param("id"));
    if (!task) {
      return c.json({ message: "Task not found" }, 404);
    }
    if (!(await canUseProject(c, task.projectId, false))) return taskDenied(c);
    return c.json(task);
  } catch (error) {
    console.error("Error fetching task:", error);
    return c.json({ message: "Failed to fetch task" }, 500);
  }
});

tasksRoutes.post("/api/tasks", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const data = insertTaskSchema.parse(body);
    if (!(await canUseProject(c, data.projectId, true))) return taskDenied(c);
    if (data.featuredPhotoUrl) data.featuredPhotoUrl = await validateMediaUrl(data.featuredPhotoUrl, data.projectId);

    const [project, phase] = await Promise.all([
      storage.getProject(data.projectId),
      storage.getPhase(data.phaseId),
    ]);
    if (project?.isArchived) {
      return c.json({ message: "This project is archived and can't accept new tasks. Unarchive it first." }, 409);
    }
    if (phase?.isArchived) {
      return c.json({ message: "This phase is archived and can't accept new tasks. Unarchive it first." }, 409);
    }

    const task = await withEntitlementLock(async () => {
      const itemLimit = await checkItemsPerProjectLimit(data.projectId);
      if (!itemLimit.allowed) {
        throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(itemLimit.limit));
      }
      return storage.createTask(data);
    });

    return c.json(task);
  } catch (error) {
    if (error instanceof EntitlementLimitError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error creating task:", error);
    return c.json({ message: "Failed to create task" }, 400);
  }
});

tasksRoutes.patch("/api/tasks/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const existing = await storage.getTask(id);
    if (!existing) {
      return c.json({ message: "Task not found" }, 404);
    }
    if (!(await canUseProject(c, existing.projectId, true))) return taskDenied(c);
    if (existing.isArchived) {
      return c.json({ message: "This task is archived and can't be edited. Unarchive it first." }, 409);
    }
    const body = await readJsonBody(c);
    const data = insertTaskSchema.partial().omit({ projectId: true }).parse(body);
    if (data.featuredPhotoUrl) data.featuredPhotoUrl = await validateMediaUrl(data.featuredPhotoUrl, existing.projectId, existing.featuredPhotoUrl ? [existing.featuredPhotoUrl] : []);
    const task = await storage.updateTask(id, data);
    if (data.featuredPhotoUrl !== undefined && existing.featuredPhotoUrl) await cleanupShowcaseVideos(existing.projectId, [existing.featuredPhotoUrl]).catch(error => console.error("Unused media cleanup failed", error));
    return c.json(task);
  } catch (error) {
    console.error("Error updating task:", error);
    if (error instanceof EntitlementLimitError) return c.json({ message: error.message }, error.status);
    return c.json({ message: "Failed to update task" }, 400);
  }
});

tasksRoutes.post("/api/tasks/:id/archive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const task = await storage.getTask(id);
    if (!task) {
      return c.json({ message: "Task not found" }, 404);
    }
    if (!(await canUseProject(c, task.projectId, true, true))) return taskDenied(c);
    await archiveTask(id);
    return c.json(await storage.getTask(id));
  } catch (error) {
    console.error("Error archiving task:", error);
    return c.json({ message: "Failed to archive task" }, 500);
  }
});

tasksRoutes.post("/api/tasks/:id/unarchive", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const existing = await storage.getTask(id);
    if (existing && !(await canUseProject(c, existing.projectId, true, true))) return taskDenied(c);
    await unarchiveTask(id);
    return c.json(await storage.getTask(id));
  } catch (error) {
    if (error instanceof EntitlementLimitError || error instanceof NotFoundError) {
      return c.json({ message: error.message }, error.status);
    }
    console.error("Error unarchiving task:", error);
    return c.json({ message: "Failed to unarchive task" }, 500);
  }
});

tasksRoutes.delete("/api/tasks/:id", requireAuth, async (c) => {
  try {
    const task = await storage.getTask(c.req.param("id"));
    if (!task) {
      return c.json({ message: "Task not found" }, 404);
    }
    if (!(await canUseProject(c, task.projectId, true))) return taskDenied(c);
    const [photos, ideas] = await Promise.all([storage.getTaskPhotos(task.id), storage.getIdeasByTaskId(task.id)]);
    const mediaUrls = [
      task.featuredPhotoUrl,
      ...photos.map((photo) => photo.photoUrl),
      ...ideas.flatMap((idea) => idea.imageUrls ?? []),
    ];
    const rollbackAssets = await removeManagedAssets(mediaUrls.filter(url => !isVideoUrl(url)));
    try {
      await storage.deleteTask(task.id);
    } catch (error) {
      await rollbackAssets();
      throw error;
    }
    await cleanupShowcaseVideos(task.projectId, mediaUrls.filter((url): url is string => !!url)).catch(error => console.error("Unused media cleanup failed", error));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting task:", error);
    return c.json({ message: "Failed to delete task" }, 400);
  }
});

tasksRoutes.patch("/api/tasks/:id/visibility", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const { isPublic } = body ?? {};
    const existing = await storage.getTask(c.req.param("id"));
    if (!existing) {
      return c.json({ message: "Task not found" }, 404);
    }
    if (!(await canUseProject(c, existing.projectId, true))) return taskDenied(c);
    const task = await storage.updateTask(c.req.param("id"), { isPublic });
    return c.json(task);
  } catch (error) {
    console.error("Error updating task visibility:", error);
    return c.json({ message: "Failed to update task visibility" }, 400);
  }
});

// Task room routes
tasksRoutes.get("/api/tasks/:taskId/rooms", requireAuth, async (c) => {
  try {
    const task = await storage.getTask(c.req.param("taskId"));
    if (!(await canUseProject(c, task?.projectId, false))) return taskDenied(c);
    const taskRooms = await storage.getTaskRooms(c.req.param("taskId"));
    return c.json(taskRooms);
  } catch (error) {
    console.error("Error fetching task rooms:", error);
    return c.json({ message: "Failed to fetch task rooms" }, 500);
  }
});

tasksRoutes.post("/api/tasks/:taskId/rooms", requireAuth, async (c) => {
  try {
    const body = await readJsonBody(c);
    const task = await storage.getTask(c.req.param("taskId"));
    if (!(await canUseProject(c, task?.projectId, true))) return taskDenied(c);
    const data = insertTaskRoomSchema.parse({
      taskId: c.req.param("taskId"),
      roomId: body?.roomId,
    });
    const taskRoom = await storage.createTaskRoom(data);
    return c.json(taskRoom);
  } catch (error) {
    console.error("Error adding task room:", error);
    return c.json({ message: "Failed to add task room" }, 400);
  }
});

tasksRoutes.delete("/api/task-rooms/:id", requireAuth, async (c) => {
  try {
    const link = await storage.getTaskRoom(c.req.param("id"));
    const task = link ? await storage.getTask(link.taskId) : undefined;
    if (!(await canUseProject(c, task?.projectId, true))) return taskDenied(c);
    await storage.deleteTaskRoom(c.req.param("id"));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting task room:", error);
    return c.json({ message: "Failed to delete task room" }, 400);
  }
});

// Task photo routes
tasksRoutes.get("/api/tasks/:taskId/photos", requireAuth, async (c) => {
  try {
    const task = await storage.getTask(c.req.param("taskId"));
    if (!(await canUseProject(c, task?.projectId, false))) return taskDenied(c);
    const photos = await storage.getTaskPhotos(c.req.param("taskId"));
    return c.json(photos);
  } catch (error) {
    console.error("Error fetching task photos:", error);
    return c.json({ message: "Failed to fetch task photos" }, 500);
  }
});

tasksRoutes.post("/api/tasks/:taskId/photos", requireAuth, bodyLimit({ maxSize: MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024 }), async (c) => {
  let newUpload: string | undefined;
  try {
    const taskId = c.req.param("taskId");
    const parentTask = await storage.getTask(taskId);
    if (!(await canUseProject(c, parentTask?.projectId, true))) return taskDenied(c);
    const form = await c.req.parseBody();
    const file = await toUploadedFile(form.photo);
    let photoUrl = typeof form.photoUrl === "string" ? form.photoUrl : undefined;
    if (photoUrl) photoUrl = await validateMediaUrl(photoUrl, parentTask!.projectId);

    if (file) {
      const storageLimit = await checkStorageLimit(file.size);
      if (!storageLimit.allowed) {
        return c.json({ message: entitlementMessages.storageBytes(storageLimit.limit) }, 403);
      }
      const task = await storage.getTask(taskId);
      const { url } = await storeMediaAsset("tasks/photos", file, {
        projectId: task?.projectId,
        uploadedBy: c.get("user")?.claims.sub,
      });
      photoUrl = url;
      newUpload = url;
    }

    const data = insertTaskPhotoSchema.parse({
      taskId,
      photoUrl,
      caption: form.caption,
      photoType: form.photoType || null,
      order: parseInt((form.order as string) || "0"),
    });
    const photo = await storage.createTaskPhoto(data);
    return c.json(photo);
  } catch (error) {
    console.error("Error adding task photo:", error);
    if (newUpload) await removeManagedAssets([newUpload]);
    if (error instanceof EntitlementLimitError) return c.json({ message: error.message }, error.status);
    return c.json({ message: "Failed to add task photo" }, 400);
  }
});

tasksRoutes.post("/api/tasks/:taskId/featured-photo", requireAuth, bodyLimit({ maxSize: MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024 }), async (c) => {
  try {
  const form = await c.req.parseBody();
  const file = await toUploadedFile(form.photo);
  if (!file) return c.json({ message: "Photo is required" }, 400);
  const task = await storage.getTask(c.req.param("taskId"));
  if (!task) return c.json({ message: "Task not found" }, 404);
  if (!(await canUseProject(c, task.projectId, true))) return taskDenied(c);
  const storageLimit = await checkStorageLimit(file.size);
  if (!storageLimit.allowed) {
    return c.json({ message: entitlementMessages.storageBytes(storageLimit.limit) }, 403);
  }
  const uploaded = await storeMediaAsset("tasks/featured", file, {
    projectId: task.projectId,
    uploadedBy: c.get("user")?.claims.sub,
  });
  const restoreOld = await removeManagedAssets(isVideoUrl(task.featuredPhotoUrl) ? [] : [task.featuredPhotoUrl], { replacing: true });
  try {
    const updated = await storage.updateTask(task.id, { featuredPhotoUrl: uploaded.url });
    if (task.featuredPhotoUrl) await cleanupShowcaseVideos(task.projectId, [task.featuredPhotoUrl]).catch(error => console.error("Unused media cleanup failed", error));
    return c.json(updated);
  } catch (error) {
    await restoreOld();
    await removeManagedAssets([uploaded.url]);
    throw error;
  }
  } catch (error) {
    console.error("Could not save media:", error);
    return c.json({ message: error instanceof EntitlementLimitError ? error.message : "Could not save media" }, error instanceof EntitlementLimitError ? 403 : 400);
  }
});

tasksRoutes.patch("/api/task-photos/:id", requireAuth, async (c) => {
  try {
    const existingPhoto = await storage.getTaskPhoto(c.req.param("id"));
    const photoTask = existingPhoto ? await storage.getTask(existingPhoto.taskId) : undefined;
    if (!(await canUseProject(c, photoTask?.projectId, true))) return taskDenied(c);
    const body = await readJsonBody(c);
    const data = insertTaskPhotoSchema.partial().omit({ taskId: true }).parse(body);
    if (data.photoUrl) data.photoUrl = await validateMediaUrl(data.photoUrl, photoTask!.projectId, existingPhoto ? [existingPhoto.photoUrl] : []);
    const photo = await storage.updateTaskPhoto(c.req.param("id"), data);
    if (data.photoUrl) await cleanupShowcaseVideos(photoTask!.projectId, [existingPhoto!.photoUrl]).catch(error => console.error("Unused media cleanup failed", error));
    return c.json(photo);
  } catch (error) {
    console.error("Error updating task photo:", error);
    if (error instanceof EntitlementLimitError) return c.json({ message: error.message }, error.status);
    return c.json({ message: "Failed to update task photo" }, 400);
  }
});

tasksRoutes.delete("/api/task-photos/:id", requireAuth, async (c) => {
  try {
    const photo = await storage.getTaskPhoto(c.req.param("id"));
    if (!photo) {
      return c.json({ message: "Task photo not found" }, 404);
    }
    const photoTask = await storage.getTask(photo.taskId);
    if (!(await canUseProject(c, photoTask?.projectId, true))) return taskDenied(c);
    const rollbackAssets = await removeManagedAssets(isVideoUrl(photo.photoUrl) ? [] : [photo.photoUrl]);
    try {
      await storage.deleteTaskPhoto(photo.id);
    } catch (error) {
      await rollbackAssets();
      throw error;
    }
    await cleanupShowcaseVideos(photoTask!.projectId, [photo.photoUrl]).catch(error => console.error("Unused media cleanup failed", error));
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting task photo:", error);
    return c.json({ message: "Failed to delete task photo" }, 400);
  }
});

// Task cost routes
tasksRoutes.get("/api/tasks/:taskId/costs", requireAuth, async (c) => {
  try {
    const task = await storage.getTask(c.req.param("taskId"));
    if (!(await canUseProject(c, task?.projectId, false))) return taskDenied(c);
    const costs = await storage.getTaskCosts(c.req.param("taskId"));
    return c.json(costs);
  } catch (error) {
    console.error("Error fetching task costs:", error);
    return c.json({ message: "Failed to fetch task costs" }, 500);
  }
});

tasksRoutes.post("/api/tasks/:taskId/costs", requireAuth, async (c) => {
  try {
    const taskId = c.req.param("taskId");
    const task = await storage.getTask(taskId);
    if (!task || !(await canAccessProject(task.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Task access denied" }, 403);
    }
    const body = await readJsonBody(c);
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(String(body.amount))) {
      return c.json({ message: "Invalid amount" }, 400);
    }
    if (body.vendorId) {
      const vendors = await storage.getVendorsByProjectId(task.projectId);
      if (!vendors.some((vendor) => vendor.id === body.vendorId)) {
        return c.json({ message: "Vendor does not belong to this project" }, 400);
      }
    }

    const data = insertTaskCostSchema.parse({
      taskId,
      description: body.description,
      amount: body.amount,
      vendorId: body.vendorId || null,
    });
    const cost = await storage.createTaskCost(data);
    return c.json(cost);
  } catch (error) {
    console.error("Error adding task cost:", error);
    return c.json({ message: "Failed to add task cost" }, 400);
  }
});

tasksRoutes.patch("/api/task-costs/:id", requireAuth, async (c) => {
  try {
    const existing = await storage.getTaskCost(c.req.param("id"));
    const task = existing ? await storage.getTask(existing.taskId) : undefined;
    if (!task || !(await canAccessProject(task.projectId, c.get("user")!.claims.sub, true))) {
      return c.json({ message: "Task access denied" }, 403);
    }
    const body = await readJsonBody(c);
    const data = insertTaskCostSchema.partial().omit({ taskId: true }).parse(body);
    if (data.amount != null && (!Number.isFinite(Number(data.amount)) || Number(data.amount) < 0)) {
      return c.json({ message: "Invalid amount" }, 400);
    }
    if (data.vendorId && !(await storage.getVendorsByProjectId(task.projectId)).some((vendor) => vendor.id === data.vendorId)) {
      return c.json({ message: "Invalid vendor" }, 400);
    }
    const cost = await storage.updateTaskCost(c.req.param("id"), data);
    return c.json(cost);
  } catch (error) {
    console.error("Error updating task cost:", error);
    return c.json({ message: "Failed to update task cost" }, 400);
  }
});

tasksRoutes.delete("/api/task-costs/:id", requireAuth, async (c) => {
  try {
    const cost = await storage.getTaskCost(c.req.param("id"));
    if (!cost) {
      return c.json({ message: "Task cost not found" }, 404);
    }
    const costTask = await storage.getTask(cost.taskId);
    if (!(await canUseProject(c, costTask?.projectId, true))) return taskDenied(c);
    await storage.deleteTaskCost(cost.id);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting task cost:", error);
    return c.json({ message: "Failed to delete task cost" }, 400);
  }
});

export default tasksRoutes;
