import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { entitlementReconciliations, ideas, projects, tasks } from "@database/schema";
import { countItemsForProject, getEntitlements, withEntitlementLock } from "../entitlements";
import { archiveIdeaCoreForReconcile, archiveProjectCoreForReconcile, archiveTaskCoreForReconcile } from "./archive";

export interface ReconcileResult {
  archivedProjectIds: string[];
  unpublishedProjectIds: string[];
  archivedItems: Array<{ type: "idea" | "task"; id: string; projectId: string }>;
}

const EMPTY_RESULT: ReconcileResult = { archivedProjectIds: [], unpublishedProjectIds: [], archivedItems: [] };

/**
 * Runs after every server boot (see bootstrapDatabase in sql-bootstrap.ts) so
 * that a plan downgrade — which today is just a PLAN_TIER env var flip
 * followed by a restart, since there's no live billing webhook yet — takes
 * effect without a human having to separately trigger cleanup. It's
 * idempotent: usage already under the current limits means every step below
 * is a no-op, so running it on every boot (including dev's --hot reloads) is
 * safe, just occasionally redundant.
 *
 * Deliberately does NOT touch storage or collaborators: archiving doesn't
 * free a single byte already written to disk/S3/R2 (the data has to stay,
 * per the "don't lose data" requirement this whole feature exists for), and
 * removing a person from a project is a much more sensitive action than
 * hiding a project — enforcement of new uploads/invites is enough there.
 */
export async function reconcileEntitlements(): Promise<ReconcileResult> {
  const entitlements = getEntitlements();
  if (
    !Number.isFinite(entitlements.maxActiveProjects) &&
    !Number.isFinite(entitlements.maxPublicShowcases) &&
    !Number.isFinite(entitlements.maxItemsPerProject)
  ) {
    return EMPTY_RESULT; // selfhost / unlimited: nothing to reconcile, ever.
  }

  return withEntitlementLock(async () => {
    const now = new Date();
    const archivedProjectIds: string[] = [];
    const unpublishedProjectIds: string[] = [];
    const archivedItems: Array<{ type: "idea" | "task"; id: string; projectId: string }> = [];

    // 1. Active projects over the cap: archive the oldest first until the
    // count fits. Cascades to that project's phases/tasks/ideas.
    if (Number.isFinite(entitlements.maxActiveProjects)) {
      const activeProjects = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.isArchived, false), eq(projects.isExample, false)))
        .orderBy(asc(projects.createdAt));
      const excess = activeProjects.length - entitlements.maxActiveProjects;
      for (let i = 0; i < excess; i++) {
        await archiveProjectCoreForReconcile(activeProjects[i].id, now);
        archivedProjectIds.push(activeProjects[i].id);
      }
    }

    // 2. Public showcases over the cap among what's still active: unpublish
    // (not archive — the project itself may otherwise be fine) the oldest
    // excess. Projects archived in step 1 are already excluded from the
    // public count, so this only ever touches projects that are still active.
    if (Number.isFinite(entitlements.maxPublicShowcases)) {
      const publicProjects = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.isPublic, true), eq(projects.isArchived, false), eq(projects.isExample, false)))
        .orderBy(asc(projects.createdAt));
      const excess = publicProjects.length - entitlements.maxPublicShowcases;
      for (let i = 0; i < excess; i++) {
        await db.update(projects).set({ isPublic: false }).where(eq(projects.id, publicProjects[i].id));
        unpublishedProjectIds.push(publicProjects[i].id);
      }
    }

    // 3. Items-per-project over the cap: for each still-active project,
    // archive its oldest ideas/tasks (interleaved by creation date) until
    // the combined idea+task+featured-item count fits. Recomputed after each
    // step because archiving a task cascades to its ideas too, which can
    // clear more of the excess than one item at a time.
    if (Number.isFinite(entitlements.maxItemsPerProject)) {
      const activeProjects = await db.select({ id: projects.id }).from(projects).where(eq(projects.isArchived, false));
      for (const project of activeProjects) {
        const [projectIdeas, projectTasks] = await Promise.all([
          db
            .select({ id: ideas.id, createdAt: ideas.createdAt })
            .from(ideas)
            .where(and(eq(ideas.projectId, project.id), eq(ideas.kind, "idea"), eq(ideas.isArchived, false))),
          db
            .select({ id: tasks.id, createdAt: tasks.createdAt })
            .from(tasks)
            .where(and(eq(tasks.projectId, project.id), eq(tasks.isArchived, false))),
        ]);
        const combined = [
          ...projectIdeas.map((row) => ({ type: "idea" as const, id: row.id, createdAt: row.createdAt })),
          ...projectTasks.map((row) => ({ type: "task" as const, id: row.id, createdAt: row.createdAt })),
        ].sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime());

        let current = await countItemsForProject(project.id);
        for (const item of combined) {
          if (current <= entitlements.maxItemsPerProject) break;
          if (item.type === "idea") {
            await archiveIdeaCoreForReconcile(item.id, now);
          } else {
            await archiveTaskCoreForReconcile(item.id, now);
          }
          archivedItems.push({ type: item.type, id: item.id, projectId: project.id });
          current = await countItemsForProject(project.id);
        }
      }
    }

    if (archivedProjectIds.length || unpublishedProjectIds.length || archivedItems.length) {
      console.log(
        `[entitlements] Plan reconciliation: archived ${archivedProjectIds.length} project(s), unpublished ${unpublishedProjectIds.length} showcase(s), archived ${archivedItems.length} item(s).`,
      );
      // Recorded so the owner sees *why* something changed instead of just
      // finding a project archived with no explanation — see
      // server/http/routes/entitlements.ts's reconciliation-events endpoints
      // and the client banner that reads them.
      await db.insert(entitlementReconciliations).values({
        archivedProjectIds,
        unpublishedProjectIds,
        archivedItems,
      });
    }

    return { archivedProjectIds, unpublishedProjectIds, archivedItems };
  });
}

export interface ReconciliationEventView {
  id: string;
  createdAt: Date | null;
  acknowledgedAt: Date | null;
  archivedProjects: Array<{ id: string; name: string }>;
  unpublishedProjects: Array<{ id: string; name: string }>;
  archivedItems: Array<{ type: "idea" | "task"; id: string; title: string; projectId: string; projectName: string }>;
}

/** Unacknowledged-by-default so a dismissed banner doesn't keep coming back. */
export async function listReconciliationEvents(options: { includeAcknowledged?: boolean } = {}): Promise<ReconciliationEventView[]> {
  const rows = await db
    .select()
    .from(entitlementReconciliations)
    .where(options.includeAcknowledged ? undefined : isNull(entitlementReconciliations.acknowledgedAt))
    .orderBy(asc(entitlementReconciliations.createdAt));
  if (!rows.length) return [];

  const allProjectIds = new Set<string>();
  const allIdeaIds = new Set<string>();
  const allTaskIds = new Set<string>();
  for (const row of rows) {
    const archivedProjectIds = row.archivedProjectIds as string[];
    const unpublishedProjectIds = row.unpublishedProjectIds as string[];
    const archivedItems = row.archivedItems as ReconciliationEventView["archivedItems"];
    archivedProjectIds.forEach((id) => allProjectIds.add(id));
    unpublishedProjectIds.forEach((id) => allProjectIds.add(id));
    for (const item of archivedItems) {
      allProjectIds.add(item.projectId);
      if (item.type === "idea") allIdeaIds.add(item.id);
      else allTaskIds.add(item.id);
    }
  }

  const [projectRows, ideaRows, taskRows] = await Promise.all([
    allProjectIds.size
      ? db.select({ id: projects.id, name: projects.name }).from(projects).where(inArray(projects.id, [...allProjectIds]))
      : Promise.resolve([]),
    allIdeaIds.size
      ? db.select({ id: ideas.id, title: ideas.title }).from(ideas).where(inArray(ideas.id, [...allIdeaIds]))
      : Promise.resolve([]),
    allTaskIds.size
      ? db.select({ id: tasks.id, name: tasks.name }).from(tasks).where(inArray(tasks.id, [...allTaskIds]))
      : Promise.resolve([]),
  ]);
  const projectNames = new Map(projectRows.map((row) => [row.id, row.name]));
  const ideaTitles = new Map(ideaRows.map((row) => [row.id, row.title]));
  const taskNames = new Map(taskRows.map((row) => [row.id, row.name]));

  return rows.map((row) => {
    const archivedProjectIds = row.archivedProjectIds as string[];
    const unpublishedProjectIds = row.unpublishedProjectIds as string[];
    const archivedItems = row.archivedItems as Array<{ type: "idea" | "task"; id: string; projectId: string }>;
    return {
      id: row.id,
      createdAt: row.createdAt,
      acknowledgedAt: row.acknowledgedAt,
      archivedProjects: archivedProjectIds.map((id) => ({ id, name: projectNames.get(id) ?? "Untitled project" })),
      unpublishedProjects: unpublishedProjectIds.map((id) => ({ id, name: projectNames.get(id) ?? "Untitled project" })),
      archivedItems: archivedItems.map((item) => ({
        type: item.type,
        id: item.id,
        title: (item.type === "idea" ? ideaTitles.get(item.id) : taskNames.get(item.id)) ?? "Untitled item",
        projectId: item.projectId,
        projectName: projectNames.get(item.projectId) ?? "Untitled project",
      })),
    };
  });
}

export async function acknowledgeReconciliationEvent(id: string): Promise<void> {
  await db.update(entitlementReconciliations).set({ acknowledgedAt: new Date() }).where(eq(entitlementReconciliations.id, id));
}
