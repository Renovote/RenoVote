import { and, asc, count, eq } from "drizzle-orm";
import { db } from "../db";
import { addresses, ideas, phases, projects, tasks } from "@database/schema";
import {
  checkActiveProjectLimit,
  checkItemsPerProjectLimit,
  countItemsForProject,
  entitlementMessages,
  EntitlementLimitError,
  getEntitlements,
  withEntitlementLock,
} from "../entitlements";

export class NotFoundError extends Error {
  readonly status = 404;
}

/**
 * Archiving: the customer-facing alternative to deleting data when a tenant
 * is over their (possibly newly downgraded) plan limits. An archived
 * address/project/phase/task/idea keeps its data, can't be interacted with,
 * doesn't count toward any entitlement, and — for projects — is hidden from
 * the public showcase regardless of its isPublic flag. Archiving cascades
 * down the ownership tree (address -> projects -> phases/tasks -> ideas);
 * unarchiving cascades the same way, on the assumption that whoever restores
 * a project wants everything that went down with it back too.
 *
 * The *Core functions below do the actual cascade and take no lock — they're
 * building blocks for withEntitlementLock-wrapped callers (the exported
 * functions) and for reconcile.ts, which runs several of these inside one
 * lock acquisition of its own. withEntitlementLock is not reentrant, so
 * never call an exported (locked) function from inside another locked
 * callback — call the Core function instead.
 */

async function archiveIdeaCore(ideaId: string, now: Date): Promise<void> {
  await db.update(ideas).set({ isArchived: true, archivedAt: now }).where(eq(ideas.id, ideaId));
}

async function archiveTaskCore(taskId: string, now: Date): Promise<void> {
  await db.update(tasks).set({ isArchived: true, archivedAt: now }).where(eq(tasks.id, taskId));
  await db.update(ideas).set({ isArchived: true, archivedAt: now }).where(eq(ideas.taskId, taskId));
}

async function archivePhaseCore(phaseId: string, now: Date): Promise<void> {
  await db.update(phases).set({ isArchived: true, archivedAt: now }).where(eq(phases.id, phaseId));
  const phaseTasks = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.phaseId, phaseId));
  for (const task of phaseTasks) {
    await archiveTaskCore(task.id, now);
  }
}

// Unlocked entry points for server/services/entitlements-reconcile.ts, which
// runs its whole pass inside a single withEntitlementLock acquisition of its
// own — calling the locked exports below from in there would deadlock (see
// the file-level comment on withEntitlementLock's non-reentrancy).
export const archiveIdeaCoreForReconcile = archiveIdeaCore;
export const archiveTaskCoreForReconcile = archiveTaskCore;

async function archiveProjectCore(projectId: string, now: Date): Promise<void> {
  // Unpublishing here (rather than only filtering isArchived at every public
  // read site) means every existing "eq(projects.isPublic, true)" showcase
  // query — there are over a dozen across showcase-public.ts and
  // projects.ts — automatically stops surfacing an archived project's
  // showcase with no changes needed at each call site. Deliberately NOT
  // restored on unarchive: whether to go public again is the owner's call to
  // make explicitly, not something that should silently reappear.
  await db.update(projects).set({ isArchived: true, archivedAt: now, isPublic: false }).where(eq(projects.id, projectId));
  await db.update(phases).set({ isArchived: true, archivedAt: now }).where(eq(phases.projectId, projectId));
  await db.update(tasks).set({ isArchived: true, archivedAt: now }).where(eq(tasks.projectId, projectId));
  await db.update(ideas).set({ isArchived: true, archivedAt: now }).where(eq(ideas.projectId, projectId));
}

export const archiveProjectCoreForReconcile = archiveProjectCore;

async function archiveAddressCore(addressId: string, now: Date): Promise<void> {
  await db.update(addresses).set({ isArchived: true, archivedAt: now }).where(eq(addresses.id, addressId));
  const addressProjects = await db.select({ id: projects.id }).from(projects).where(eq(projects.addressId, addressId));
  for (const project of addressProjects) {
    await archiveProjectCore(project.id, now);
  }
}

async function unarchiveIdeaCore(ideaId: string): Promise<void> {
  await db.update(ideas).set({ isArchived: false, archivedAt: null }).where(eq(ideas.id, ideaId));
}

async function unarchiveTaskCore(taskId: string): Promise<void> {
  await db.update(tasks).set({ isArchived: false, archivedAt: null }).where(eq(tasks.id, taskId));
  await db.update(ideas).set({ isArchived: false, archivedAt: null }).where(eq(ideas.taskId, taskId));
}

async function unarchivePhaseCore(phaseId: string): Promise<void> {
  await db.update(phases).set({ isArchived: false, archivedAt: null }).where(eq(phases.id, phaseId));
  const phaseTasks = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.phaseId, phaseId));
  for (const task of phaseTasks) {
    await unarchiveTaskCore(task.id);
  }
}

async function unarchiveProjectCore(projectId: string): Promise<void> {
  await db.update(projects).set({ isArchived: false, archivedAt: null }).where(eq(projects.id, projectId));
  await db.update(phases).set({ isArchived: false, archivedAt: null }).where(eq(phases.projectId, projectId));
  await db.update(tasks).set({ isArchived: false, archivedAt: null }).where(eq(tasks.projectId, projectId));
  await db.update(ideas).set({ isArchived: false, archivedAt: null }).where(eq(ideas.projectId, projectId));
}

async function countArchivedChildIdeas(taskId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(ideas)
    .where(and(eq(ideas.taskId, taskId), eq(ideas.isArchived, true)));
  return row?.value ?? 0;
}

// ---- Public (locked, quota-checked) API ----

export async function archiveIdea(ideaId: string): Promise<void> {
  return withEntitlementLock(() => archiveIdeaCore(ideaId, new Date()));
}

export async function archiveTask(taskId: string): Promise<void> {
  return withEntitlementLock(() => archiveTaskCore(taskId, new Date()));
}

export async function archivePhase(phaseId: string): Promise<void> {
  return withEntitlementLock(() => archivePhaseCore(phaseId, new Date()));
}

export async function archiveProject(projectId: string): Promise<void> {
  return withEntitlementLock(() => archiveProjectCore(projectId, new Date()));
}

export async function archiveAddress(addressId: string): Promise<void> {
  return withEntitlementLock(() => archiveAddressCore(addressId, new Date()));
}

/**
 * Unarchiving is where the quota re-enters: restoring something has to fit
 * under whatever the plan's current limits are, which may have shrunk since
 * it was archived (or archiving may have been a manual choice unrelated to
 * any limit at all). Each check below uses the same "current < limit" test
 * as the original create-time check, since the thing being restored is, by
 * definition, not counted in "current" yet.
 */

export async function unarchiveIdea(ideaId: string): Promise<void> {
  return withEntitlementLock(async () => {
    const [idea] = await db.select({ projectId: ideas.projectId }).from(ideas).where(eq(ideas.id, ideaId));
    if (!idea) throw new NotFoundError("Idea not found");
    const limit = await checkItemsPerProjectLimit(idea.projectId);
    if (!limit.allowed) {
      throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(limit.limit));
    }
    await unarchiveIdeaCore(ideaId);
  });
}

export async function unarchiveTask(taskId: string): Promise<void> {
  return withEntitlementLock(async () => {
    const [task] = await db.select({ projectId: tasks.projectId }).from(tasks).where(eq(tasks.id, taskId));
    if (!task) throw new NotFoundError("Task not found");
    // Restoring a task also restores whichever of its ideas were archived
    // alongside it, so the quota check has to cover the whole bundle, not
    // just the task itself.
    const bundleSize = 1 + (await countArchivedChildIdeas(taskId));
    const limits = getEntitlements();
    if (Number.isFinite(limits.maxItemsPerProject)) {
      const current = await countItemsForProject(task.projectId);
      if (current + bundleSize > limits.maxItemsPerProject) {
        throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(limits.maxItemsPerProject));
      }
    }
    await unarchiveTaskCore(taskId);
  });
}

export async function unarchivePhase(phaseId: string): Promise<void> {
  return withEntitlementLock(async () => {
    const [phase] = await db.select({ projectId: phases.projectId }).from(phases).where(eq(phases.id, phaseId));
    if (!phase) throw new NotFoundError("Phase not found");
    const phaseTasks = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.phaseId, phaseId), eq(tasks.isArchived, true)));
    let bundleSize = 0;
    for (const task of phaseTasks) {
      bundleSize += 1 + (await countArchivedChildIdeas(task.id));
    }
    const limits = getEntitlements();
    if (Number.isFinite(limits.maxItemsPerProject) && bundleSize > 0) {
      const current = await countItemsForProject(phase.projectId);
      if (current + bundleSize > limits.maxItemsPerProject) {
        throw new EntitlementLimitError(entitlementMessages.maxItemsPerProject(limits.maxItemsPerProject));
      }
    }
    await unarchivePhaseCore(phaseId);
  });
}

/**
 * Only re-checks the active-project slot, not items-per-project: a
 * project's own item count doesn't change while it's archived, so if it fit
 * before, restoring it doesn't need re-litigating item-by-item (unless the
 * plan's per-project cap has since shrunk too, which is a rarer compounding
 * edge case left for later).
 */
export async function unarchiveProject(projectId: string): Promise<void> {
  return withEntitlementLock(async () => {
    const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId));
    if (!project) throw new NotFoundError("Project not found");
    const limit = await checkActiveProjectLimit();
    if (!limit.allowed) {
      throw new EntitlementLimitError(entitlementMessages.maxActiveProjects(limit.limit));
    }
    await unarchiveProjectCore(projectId);
  });
}

export interface UnarchiveAddressResult {
  restoredProjectIds: string[];
  skippedProjectIds: string[];
}

/**
 * Addresses have no entitlement of their own, but cascading down can try to
 * restore several projects at once, each of which needs its own
 * active-project slot. Restores as many as fit (oldest first) and leaves the
 * rest archived rather than failing the whole action.
 */
export async function unarchiveAddress(addressId: string): Promise<UnarchiveAddressResult> {
  return withEntitlementLock(async () => {
    const [address] = await db.select({ id: addresses.id }).from(addresses).where(eq(addresses.id, addressId));
    if (!address) throw new NotFoundError("Address not found");

    const archivedProjects = await db
      .select({ id: projects.id, createdAt: projects.createdAt })
      .from(projects)
      .where(and(eq(projects.addressId, addressId), eq(projects.isArchived, true)))
      .orderBy(asc(projects.createdAt));

    const limits = getEntitlements();
    const restoredProjectIds: string[] = [];
    const skippedProjectIds: string[] = [];

    for (const project of archivedProjects) {
      if (Number.isFinite(limits.maxActiveProjects)) {
        const activeCount = await activeProjectCount();
        if (activeCount >= limits.maxActiveProjects) {
          skippedProjectIds.push(project.id);
          continue;
        }
      }
      await unarchiveProjectCore(project.id);
      restoredProjectIds.push(project.id);
    }

    await db.update(addresses).set({ isArchived: false, archivedAt: null }).where(eq(addresses.id, addressId));

    return { restoredProjectIds, skippedProjectIds };
  });
}

async function activeProjectCount(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(projects).where(eq(projects.isArchived, false));
  return row?.value ?? 0;
}
