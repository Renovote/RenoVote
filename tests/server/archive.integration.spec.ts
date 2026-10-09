import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-archive-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.PLAN_TIER = "free"; // maxActiveProjects: 1, maxPublicShowcases: 1, maxItemsPerProject: 50
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";

const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
const { db } = await import("../../server/db");
const { users, addresses, projects, phases, tasks, ideas, promotions, entitlementReconciliations } = await import("../../server/database/schema");
const {
  archiveProject,
  archiveTask,
  unarchiveProject,
  unarchiveTask,
  unarchiveIdea,
} = await import("../../server/services/archive");
const { reconcileEntitlements, listReconciliationEvents, acknowledgeReconciliationEvent } = await import(
  "../../server/services/entitlements-reconcile"
);
const { countActiveProjects, countItemsForProject, EntitlementLimitError } = await import("../../server/entitlements");
const { ENTITLEMENT_LIMITS } = await import("../../contracts/entitlements");

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

// Every entitlement here is instance-wide (whole DB = one tenant), so tests
// must start from a clean slate — deleting users cascades through
// addresses/projects/phases/tasks/ideas.
beforeEach(async () => {
  await bootstrapDatabase({ skipSeed: true });
  await db.delete(users);
  await db.delete(entitlementReconciliations);
});

let counter = 0;
function id(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

async function makeAddress(): Promise<string> {
  const userId = id("user");
  await db.insert(users).values({ id: userId, email: `${userId}@example.test`, name: "Owner" });
  const addressId = id("address");
  await db.insert(addresses).values({ id: addressId, userId, name: "Home", street: "1 Main St", city: "City", state: "ST", zipCode: "00000" });
  return addressId;
}

async function makeProject(addressId: string, overrides: { isPublic?: boolean; createdAt?: Date } = {}): Promise<string> {
  const [address] = await db.select({ userId: addresses.userId }).from(addresses).where(eq(addresses.id, addressId));
  const projectId = id("project");
  await db.insert(projects).values({
    id: projectId,
    addressId,
    ownerId: address!.userId,
    name: "Test project",
    isPublic: overrides.isPublic ?? false,
    createdAt: overrides.createdAt,
  });
  return projectId;
}

async function makePhase(projectId: string): Promise<string> {
  const phaseId = id("phase");
  await db.insert(phases).values({ id: phaseId, projectId, name: "Phase" });
  return phaseId;
}

async function makeTask(projectId: string, phaseId: string, createdAt?: Date): Promise<string> {
  const taskId = id("task");
  await db.insert(tasks).values({ id: taskId, projectId, phaseId, name: "Task", createdAt });
  return taskId;
}

/** An idea is independent; passing a task attaches it the way a decision would, through a promotion. */
async function makeIdea(projectId: string, createdById: string, taskId?: string, createdAt?: Date): Promise<string> {
  const ideaId = id("idea");
  await db.insert(ideas).values({ id: ideaId, projectId, title: "Idea", createdById, createdAt });
  if (taskId) await db.insert(promotions).values({ ideaId, taskId, snapshot: {} });
  return ideaId;
}

describe("archiving cascades and excludes archived rows from usage", () => {
  it("archiving a project cascades to its phases, tasks and ideas, and unpublishes it", async () => {
    const addressId = await makeAddress();
    const projectId = await makeProject(addressId, { isPublic: true });
    const phaseId = await makePhase(projectId);
    const taskId = await makeTask(projectId, phaseId);
    const [project] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
    const ideaId = await makeIdea(projectId, project!.ownerId, taskId);

    await archiveProject(projectId);

    const [archivedProject] = await db.select().from(projects).where(eq(projects.id, projectId));
    const [archivedPhase] = await db.select().from(phases).where(eq(phases.id, phaseId));
    const [archivedTask] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    const [archivedIdea] = await db.select().from(ideas).where(eq(ideas.id, ideaId));

    expect(Boolean(archivedProject.isArchived)).toBe(true);
    expect(Boolean(archivedProject.isPublic)).toBe(false); // unpublished, not just excluded from counts
    expect(Boolean(archivedPhase.isArchived)).toBe(true);
    expect(Boolean(archivedTask.isArchived)).toBe(true);
    expect(Boolean(archivedIdea.isArchived)).toBe(true);
  });

  it("archiving a task leaves its ideas alone, because an idea is independent of any task", async () => {
    const addressId = await makeAddress();
    const projectId = await makeProject(addressId);
    const phaseId = await makePhase(projectId);
    const taskId = await makeTask(projectId, phaseId);
    const [project] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
    const taskIdeaId = await makeIdea(projectId, project!.ownerId, taskId);
    const looseIdeaId = await makeIdea(projectId, project!.ownerId);

    await archiveTask(taskId);

    const [archivedTaskIdea] = await db.select().from(ideas).where(eq(ideas.id, taskIdeaId));
    const [untouchedIdea] = await db.select().from(ideas).where(eq(ideas.id, looseIdeaId));
    expect(Boolean(archivedTaskIdea.isArchived)).toBe(false);
    expect(Boolean(untouchedIdea.isArchived)).toBe(false);
    const [archivedTask] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(Boolean(archivedTask.isArchived)).toBe(true);
  });

  it("excludes archived projects and items from usage counts", async () => {
    const addressId = await makeAddress();
    const projectId = await makeProject(addressId);
    const otherProjectId = await makeProject(addressId);
    expect(await countActiveProjects()).toBe(2);

    await archiveProject(otherProjectId);
    expect(await countActiveProjects()).toBe(1);

    const phaseId = await makePhase(projectId);
    const [project] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
    const taskId = await makeTask(projectId, phaseId);
    await makeIdea(projectId, project!.ownerId);
    expect(await countItemsForProject(projectId)).toBe(2); // task + idea

    await archiveTask(taskId);
    expect(await countItemsForProject(projectId)).toBe(1); // idea only
  });
});

describe("unarchiving re-checks the current plan's limits", () => {
  it("blocks restoring a project once the active-project cap is already full", async () => {
    const addressId = await makeAddress();
    const keptProjectId = await makeProject(addressId); // fills the free tier's 1-project cap
    const archivedProjectId = await makeProject(addressId);
    await archiveProject(archivedProjectId);

    await expect(unarchiveProject(archivedProjectId)).rejects.toThrow(EntitlementLimitError);

    // Freeing the slot lets the restore go through.
    await archiveProject(keptProjectId);
    await unarchiveProject(archivedProjectId);
    const [restored] = await db.select().from(projects).where(eq(projects.id, archivedProjectId));
    expect(Boolean(restored.isArchived)).toBe(false);
  });

  it("restoring a task restores only the task, and its ideas were never archived with it", async () => {
    const addressId = await makeAddress();
    const projectId = await makeProject(addressId);
    const phaseId = await makePhase(projectId);
    const [project] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
    const taskId = await makeTask(projectId, phaseId);
    const ideaId = await makeIdea(projectId, project!.ownerId, taskId);
    await archiveTask(taskId);

    await unarchiveTask(taskId);

    const [restoredTask] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    const [restoredIdea] = await db.select().from(ideas).where(eq(ideas.id, ideaId));
    expect(Boolean(restoredTask.isArchived)).toBe(false);
    expect(Boolean(restoredIdea.isArchived)).toBe(false);
    // Deleting the task detaches the idea instead of taking it along.
    await db.delete(tasks).where(eq(tasks.id, taskId));
    expect(await db.select().from(ideas).where(eq(ideas.id, ideaId))).toHaveLength(1);
  });

  it("blocks restoring an idea once the per-project item cap is full", async () => {
    const addressId = await makeAddress();
    const projectId = await makeProject(addressId);
    const [project] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
    const ideaId = await makeIdea(projectId, project!.ownerId);
    await db.update(ideas).set({ isArchived: true }).where(eq(ideas.id, ideaId));

    // Fill the free tier's 50-item cap with other ideas so the restore has no room.
    for (let i = 0; i < 50; i++) {
      await makeIdea(projectId, project!.ownerId);
    }

    await expect(unarchiveIdea(ideaId)).rejects.toThrow(EntitlementLimitError);
  });
});

describe("reconcileEntitlements", () => {
  it("archives the oldest active projects down to the plan's cap", async () => {
    const addressId = await makeAddress();
    const older = await makeProject(addressId, { createdAt: new Date("2024-01-01") });
    const newer = await makeProject(addressId, { createdAt: new Date("2024-06-01") });

    const result = await reconcileEntitlements();

    expect(result.archivedProjectIds).toEqual([older]);
    const [olderRow] = await db.select().from(projects).where(eq(projects.id, older));
    const [newerRow] = await db.select().from(projects).where(eq(projects.id, newer));
    expect(Boolean(olderRow.isArchived)).toBe(true);
    expect(Boolean(newerRow.isArchived)).toBe(false);
  });

  it("unpublishes the oldest excess public showcases among projects that stay active", async () => {
    // The shipped plan tiers always set maxPublicShowcases == maxActiveProjects,
    // so this step can't trigger through the active-project step alone.
    // Widen just the active-project cap in memory for this one test to
    // exercise it directly, and restore it immediately after.
    const originalCap = ENTITLEMENT_LIMITS.free.maxActiveProjects;
    ENTITLEMENT_LIMITS.free.maxActiveProjects = 10;
    try {
      const addressId = await makeAddress();
      const first = await makeProject(addressId, { isPublic: true, createdAt: new Date("2024-01-01") });
      const second = await makeProject(addressId, { isPublic: true, createdAt: new Date("2024-02-01") });

      const result = await reconcileEntitlements();

      expect(result.archivedProjectIds).toEqual([]);
      expect(result.unpublishedProjectIds).toEqual([first]);
      const rows = await db.select({ id: projects.id, isPublic: projects.isPublic }).from(projects);
      const byId = Object.fromEntries(rows.map((r) => [r.id, r.isPublic]));
      expect(Boolean(byId[first])).toBe(false);
      expect(Boolean(byId[second])).toBe(true);
    } finally {
      ENTITLEMENT_LIMITS.free.maxActiveProjects = originalCap;
    }
  });

  it("archives the oldest ideas/tasks in a project once its item cap is exceeded", async () => {
    const originalCap = ENTITLEMENT_LIMITS.free.maxItemsPerProject;
    ENTITLEMENT_LIMITS.free.maxItemsPerProject = 2;
    try {
      const addressId = await makeAddress();
      const projectId = await makeProject(addressId);
      const [project] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
      const oldIdea = await makeIdea(projectId, project!.ownerId, undefined, new Date("2024-01-01"));
      const midIdea = await makeIdea(projectId, project!.ownerId, undefined, new Date("2024-02-01"));
      const newIdea = await makeIdea(projectId, project!.ownerId, undefined, new Date("2024-03-01"));

      const result = await reconcileEntitlements();

      expect(result.archivedItems).toEqual([{ type: "idea", id: oldIdea, projectId }]);
      const rows = await db.select({ id: ideas.id, isArchived: ideas.isArchived }).from(ideas);
      const byId = Object.fromEntries(rows.map((r) => [r.id, r.isArchived]));
      expect(Boolean(byId[oldIdea])).toBe(true);
      expect(Boolean(byId[midIdea])).toBe(false);
      expect(Boolean(byId[newIdea])).toBe(false);
    } finally {
      ENTITLEMENT_LIMITS.free.maxItemsPerProject = originalCap;
    }
  });

  it("is idempotent: running it again once usage fits does nothing further", async () => {
    const addressId = await makeAddress();
    await makeProject(addressId);
    await reconcileEntitlements();
    const second = await reconcileEntitlements();
    expect(second).toEqual({ archivedProjectIds: [], unpublishedProjectIds: [], archivedItems: [] });
  });

  it("records an event only when it actually changed something", async () => {
    const addressId = await makeAddress();
    await makeProject(addressId, { createdAt: new Date("2024-01-01") });
    await makeProject(addressId, { createdAt: new Date("2024-06-01") });

    await reconcileEntitlements(); // archives the older project -> should record an event
    await reconcileEntitlements(); // now idempotent -> should NOT record a second event

    const rows = await db.select().from(entitlementReconciliations);
    expect(rows).toHaveLength(1);
  });
});

describe("reconciliation events", () => {
  it("lists an unacknowledged event with resolved project and item names, then hides it once acknowledged", async () => {
    const addressId = await makeAddress();
    const older = await makeProject(addressId, { createdAt: new Date("2024-01-01") });
    await makeProject(addressId, { createdAt: new Date("2024-06-01") });
    await reconcileEntitlements();

    const events = await listReconciliationEvents();
    expect(events).toHaveLength(1);
    expect(events[0].archivedProjects).toEqual([{ id: older, name: "Test project" }]);
    expect(events[0].acknowledgedAt).toBeNull();

    await acknowledgeReconciliationEvent(events[0].id);
    expect(await listReconciliationEvents()).toEqual([]);
    expect(await listReconciliationEvents({ includeAcknowledged: true })).toHaveLength(1);
  });
});
