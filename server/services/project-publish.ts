import { and, eq } from "drizzle-orm";
import {
  phaseVisibilityOverrides,
  phases,
  ideaVisibilityOverrides,
  ideas,
  taskVisibilityOverrides,
  tasks,
  publishedVersions,
} from "@database/schema";
import { db } from "../db";
import { storage } from "../storage";

export const capturePublicSnapshotSources = async (projectId: string) => {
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
export const ensureAddressPublic = async (addressId: string) => {
  const address = await storage.getAddress(addressId);
  if (address && !address.isPublic) await storage.updateAddress(addressId, { isPublic: true });
};

// Creates the live showcase version from the project's current public content.
export const publishProjectVersion = async (projectId: string, userId: string, description?: string) => {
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

