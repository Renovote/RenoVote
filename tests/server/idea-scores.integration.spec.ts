import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;

beforeAll(async () => {
  h = await startServerHarness("idea-scores");
  await h.signInAsDemo();
});

afterAll(async () => {
  await h?.close();
});

async function newIdea(title: string, projectId = h.project.id, createdById = h.ownerId) {
  return h.storage.createIdea({ projectId, title, createdById });
}

/** A project the signed-in demo user can only see as a Viewer. */
async function viewerProject() {
  const address = await h.storage.createAddress({ userId: "demo-collaborator", name: "Viewer house", street: "3 Quiet Lane", city: "Test", country: "US" });
  const project = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Viewer project", isPublic: false });
  await h.storage.createProjectMember({ projectId: project.id, userId: h.ownerId, role: "viewer" });
  return { address, project };
}

/** A project the signed-in demo user has no access to at all. */
async function foreignProject() {
  const address = await h.storage.createAddress({ userId: "demo-collaborator", name: "Foreign house", street: "4 Private Road", city: "Test", country: "US" });
  const project = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Foreign project", isPublic: false });
  return { address, project };
}

const listIdeas = async (projectId = h.project.id) => (await h.request<any[]>("GET", `/api/projects/${projectId}/ideas`)).json!;

describe("ad hoc idea scores", () => {
  it("saves a score and returns the caller's own score and the group summary", async () => {
    const idea = await newIdea("Scored idea");
    const put = await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 7 });
    expect(put.response.status).toBe(200);
    expect(put.json).toEqual({ ideaId: idea.id, score: 7 });

    await h.storage.setIdeaScore(idea.id, "demo-collaborator", 9);
    const listed = (await listIdeas()).find((entry) => entry.id === idea.id);
    expect(listed).toMatchObject({ myScore: 7, scoreAverage: 8, scoreCount: 2 });
  });

  it("replaces the caller's score rather than adding another", async () => {
    const idea = await newIdea("Re-scored idea");
    await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 3 });
    await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 10 });
    const listed = (await listIdeas()).find((entry) => entry.id === idea.id);
    expect(listed).toMatchObject({ myScore: 10, scoreAverage: 10, scoreCount: 1 });
  });

  it("removes only the caller's score", async () => {
    const idea = await newIdea("Unscored idea");
    await h.storage.setIdeaScore(idea.id, "demo-collaborator", 6);
    await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 4 });
    expect((await h.request("DELETE", `/api/ideas/${idea.id}/score`)).response.status).toBe(200);
    const listed = (await listIdeas()).find((entry) => entry.id === idea.id);
    expect(listed).toMatchObject({ myScore: null, scoreAverage: 6, scoreCount: 1 });
  });

  it("reports no score for an idea nobody has scored", async () => {
    const idea = await newIdea("Quiet idea");
    const listed = (await listIdeas()).find((entry) => entry.id === idea.id);
    expect(listed).toMatchObject({ myScore: null, scoreAverage: null, scoreCount: 0, categoryIds: [], roomIds: [], rooms: [] });
  });

  it("rejects anything that is not a whole number from 1 to 10", async () => {
    const idea = await newIdea("Validated idea");
    for (const score of [0, 11, -1, 5.5, "high", null]) {
      const { response } = await h.request("PUT", `/api/ideas/${idea.id}/score`, { score });
      expect(response.status, String(score)).toBe(400);
    }
    expect((await h.request("PUT", `/api/ideas/${idea.id}/score`, {})).response.status).toBe(400);
  });

  it("returns 404 for an unknown idea", async () => {
    expect((await h.request("PUT", "/api/ideas/does-not-exist/score", { score: 5 })).response.status).toBe(404);
  });

  it("does not let anyone score an archived idea", async () => {
    const idea = await newIdea("Archived idea");
    await h.request("POST", `/api/ideas/${idea.id}/archive`);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 5 })).response.status).toBe(409);
  });

  it("lets a Viewer score but not change categories or rooms", async () => {
    const { project } = await viewerProject();
    const idea = await newIdea("Viewer idea", project.id, "demo-collaborator");
    expect((await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 8 })).response.status).toBe(200);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: [] })).response.status).toBe(403);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/rooms`, { roomIds: [] })).response.status).toBe(403);
  });

  it("denies scoring to someone with no access to the project", async () => {
    const { project } = await foreignProject();
    const idea = await newIdea("Foreign idea", project.id, "demo-collaborator");
    expect((await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 8 })).response.status).toBe(403);
    expect((await h.request("DELETE", `/api/ideas/${idea.id}/score`)).response.status).toBe(403);
    expect((await h.storage.getIdeaScoreSummaries(project.id, h.ownerId)).size).toBe(0);
  });

  it("stays open after an idea wins a decision", async () => {
    const { decisionStorage } = await import("../../server/decision-storage");
    const idea = await newIdea("Approved idea");
    await decisionStorage.createDecidedDecision({
      projectId: h.project.id, title: "Won", ideaId: idea.id, taskId: null, createdById: h.ownerId,
      snapshot: await decisionStorage.buildIdeaSnapshot(idea.id, "Choice"),
    });
    expect((await h.request("PUT", `/api/ideas/${idea.id}/score`, { score: 6 })).response.status).toBe(200);
  });

  it("no longer serves the old thumbs vote endpoints", async () => {
    const idea = await newIdea("Thumbs idea");
    expect((await h.request("POST", "/api/votes", { ideaId: idea.id, value: 1 })).response.status).toBe(404);
  });
});

describe("categories", () => {
  const url = () => `/api/projects/${h.project.id}/categories`;

  it("creates, lists, renames and deletes categories", async () => {
    const created = await h.request<any>("POST", url(), { name: "Backsplash tile" });
    expect(created.response.status).toBe(201);
    expect(created.json).toMatchObject({ name: "Backsplash tile", projectId: h.project.id });

    expect((await h.request<any[]>("GET", url())).json!.map((c) => c.name)).toContain("Backsplash tile");

    const renamed = await h.request<any>("PATCH", `/api/categories/${created.json.id}`, { name: "Tile" });
    expect(renamed.response.status).toBe(200);
    expect(renamed.json.name).toBe("Tile");

    expect((await h.request("DELETE", `/api/categories/${created.json.id}`)).response.status).toBe(200);
    expect((await h.request<any[]>("GET", url())).json!.map((c) => c.name)).not.toContain("Tile");
  });

  it("rejects blank names and duplicates regardless of case", async () => {
    expect((await h.request("POST", url(), { name: "   " })).response.status).toBe(400);
    expect((await h.request("POST", url(), {})).response.status).toBe(400);
    expect((await h.request("POST", url(), { name: "x".repeat(101) })).response.status).toBe(400);
    await h.request("POST", url(), { name: "Lighting" });
    expect((await h.request("POST", url(), { name: "lighting" })).response.status).toBe(409);
    const other = await h.request<any>("POST", url(), { name: "Paint" });
    expect((await h.request("PATCH", `/api/categories/${other.json.id}`, { name: "LIGHTING" })).response.status).toBe(409);
  });

  it("denies reading or changing another project's categories", async () => {
    const { project } = await foreignProject();
    const category = await h.storage.createCategory({ projectId: project.id, name: "Secret", sortOrder: 0, createdById: "demo-collaborator" });
    expect((await h.request("GET", `/api/projects/${project.id}/categories`)).response.status).toBe(403);
    expect((await h.request("POST", `/api/projects/${project.id}/categories`, { name: "Injected" })).response.status).toBe(403);
    expect((await h.request("PATCH", `/api/categories/${category.id}`, { name: "Hijacked" })).response.status).toBe(403);
    expect((await h.request("DELETE", `/api/categories/${category.id}`)).response.status).toBe(403);
    expect((await h.storage.getCategory(category.id))?.name).toBe("Secret");
  });

  it("lets a Viewer read categories but not change them", async () => {
    const { project } = await viewerProject();
    const category = await h.storage.createCategory({ projectId: project.id, name: "Visible", sortOrder: 0, createdById: "demo-collaborator" });
    expect((await h.request("GET", `/api/projects/${project.id}/categories`)).response.status).toBe(200);
    expect((await h.request("POST", `/api/projects/${project.id}/categories`, { name: "Nope" })).response.status).toBe(403);
    expect((await h.request("PATCH", `/api/categories/${category.id}`, { name: "Nope" })).response.status).toBe(403);
    expect((await h.request("DELETE", `/api/categories/${category.id}`)).response.status).toBe(403);
  });

  it("links an idea to several categories and removes the link without touching the idea", async () => {
    const idea = await newIdea("Categorised idea");
    const a = (await h.request<any>("POST", url(), { name: "Kitchen colours" })).json;
    const b = (await h.request<any>("POST", url(), { name: "Cabinet finishes" })).json;

    const set = await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: [a.id, b.id, a.id] });
    expect(set.response.status).toBe(200);
    expect((await listIdeas()).find((entry) => entry.id === idea.id).categoryIds.sort()).toEqual([a.id, b.id].sort());

    await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: [b.id] });
    expect((await listIdeas()).find((entry) => entry.id === idea.id).categoryIds).toEqual([b.id]);

    await h.request("DELETE", `/api/categories/${b.id}`);
    const after = (await listIdeas()).find((entry) => entry.id === idea.id);
    expect(after).toBeDefined();
    expect(after.categoryIds).toEqual([]);
  });

  it("refuses to link an idea to a category from another project or a missing one", async () => {
    const idea = await newIdea("Guarded idea");
    const { project } = await foreignProject();
    const foreign = await h.storage.createCategory({ projectId: project.id, name: "Foreign", sortOrder: 0, createdById: "demo-collaborator" });
    expect((await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: [foreign.id] })).response.status).toBe(400);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: ["nope"] })).response.status).toBe(400);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: "all" })).response.status).toBe(400);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: Array.from({ length: 26 }, (_, i) => `c${i}`) })).response.status).toBe(400);
  });
});

describe("idea rooms", () => {
  async function room(addressId: string, name: string, projectId: string | null) {
    return h.storage.createFloorplanRoom({ addressId, projectId, name, x: "10", y: "10", polygon: null, color: "#3b82f6", phaseId: null });
  }

  it("links an idea to rooms and reports their names so the existing room filter works", async () => {
    const idea = await newIdea("Roomy idea");
    const kitchen = await room(h.project.addressId, "Test kitchen", h.project.id);
    const hall = await room(h.project.addressId, "Test hall", h.project.id);
    const set = await h.request("PUT", `/api/ideas/${idea.id}/rooms`, { roomIds: [kitchen.id, hall.id] });
    expect(set.response.status).toBe(200);
    const listed = (await listIdeas()).find((entry) => entry.id === idea.id);
    expect(listed.roomIds.sort()).toEqual([kitchen.id, hall.id].sort());
    expect(listed.rooms.sort()).toEqual(["Test hall", "Test kitchen"]);

    await h.request("PUT", `/api/ideas/${idea.id}/rooms`, { roomIds: [] });
    expect((await listIdeas()).find((entry) => entry.id === idea.id).rooms).toEqual([]);
  });

  it("refuses a room from a different address", async () => {
    const idea = await newIdea("Wrong room idea");
    const { address } = await foreignProject();
    const foreign = await room(address.id, "Foreign room", null);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/rooms`, { roomIds: [foreign.id] })).response.status).toBe(400);
    expect((await h.request("PUT", `/api/ideas/${idea.id}/rooms`, { roomIds: ["nope"] })).response.status).toBe(400);
  });
});

describe("legacy vote migration", () => {
  const createLegacyVotes = async () => {
    await h.rawSql("CREATE TABLE IF NOT EXISTS votes (id TEXT PRIMARY KEY, idea_id TEXT NOT NULL, user_id TEXT NOT NULL, value INTEGER NOT NULL)");
  };
  const resetMarker = async () => {
    const { dataMigrations } = await import("../../server/database/schema");
    const { eq } = await import("drizzle-orm");
    await h.db.delete(dataMigrations).where(eq(dataMigrations.id, "idea_scores_from_votes"));
  };
  const tableExists = async (name: string) =>
    (await h.rawSql("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [name])).rows.length > 0;

  it("turns old thumbs into scores exactly once, then drops the old table", async () => {
    const { ideaScores } = await import("../../server/database/schema");
    const { eq } = await import("drizzle-orm");
    const up = await newIdea("Legacy up");
    const down = await newIdea("Legacy down");
    await createLegacyVotes();
    await h.rawSql("INSERT INTO votes (id, idea_id, user_id, value) VALUES ('v1', ?, ?, 1), ('v2', ?, ?, -1)", [up.id, h.ownerId, down.id, h.ownerId]);
    await resetMarker();

    await h.bootstrap.backfillIdeaScoresFromVotes();
    const scoreOf = async (ideaId: string) => (await h.db.select().from(ideaScores).where(eq(ideaScores.ideaId, ideaId)))[0]?.score;
    expect(await scoreOf(up.id)).toBe(8);
    expect(await scoreOf(down.id)).toBe(3);
    expect(await tableExists("votes")).toBe(false);

    // The person removes their score; a later restart must not bring it back, even if a votes table reappeared.
    await h.storage.deleteIdeaScore(up.id, h.ownerId);
    await createLegacyVotes();
    await h.rawSql("INSERT INTO votes (id, idea_id, user_id, value) VALUES ('v3', ?, ?, 1)", [up.id, h.ownerId]);
    await h.bootstrap.backfillIdeaScoresFromVotes();
    expect(await scoreOf(up.id)).toBeUndefined();
    await h.rawSql("DROP TABLE IF EXISTS votes");
  });

  it("does not overwrite a score someone already set under the new system", async () => {
    const idea = await newIdea("Both systems");
    await h.storage.setIdeaScore(idea.id, h.ownerId, 5);
    await createLegacyVotes();
    await h.rawSql("INSERT INTO votes (id, idea_id, user_id, value) VALUES ('v9', ?, ?, 1)", [idea.id, h.ownerId]);
    await resetMarker();
    await h.bootstrap.backfillIdeaScoresFromVotes();
    const summary = (await h.storage.getIdeaScoreSummaries(h.project.id, h.ownerId)).get(idea.id);
    expect(summary?.mine).toBe(5);
    await h.rawSql("DROP TABLE IF EXISTS votes");
  });

  it("is a harmless no-op on a database that never had a votes table", async () => {
    await resetMarker();
    await h.rawSql("DROP TABLE IF EXISTS votes");
    await expect(h.bootstrap.backfillIdeaScoresFromVotes()).resolves.toBeUndefined();
  });
});

describe("legacy idea-to-task migration", () => {
  const MARKER = "ideas_task_links_to_decisions";

  async function legacyIdea(title: string, status: string, taskId: string | null) {
    const created = await newIdea(title);
    await h.rawSql("UPDATE ideas SET task_id = ?, status = ? WHERE id = ?", [taskId, status, created.id]);
    return created;
  }

  it("turns approved ideas on a task into decided decisions that keep the task, and leaves the rest alone", async () => {
    const { dataMigrations, decisions, promotions } = await import("../../server/database/schema");
    const { eq } = await import("drizzle-orm");
    // A database from before this change still has the two legacy columns.
    await h.rawSql("ALTER TABLE ideas ADD COLUMN task_id TEXT");
    await h.rawSql("ALTER TABLE ideas ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'");
    await h.db.delete(dataMigrations).where(eq(dataMigrations.id, MARKER));

    const phase = await h.storage.createPhase({ projectId: h.project.id, name: "Legacy phase" });
    const task = await h.storage.createTask({ projectId: h.project.id, phaseId: phase.id, name: "Legacy task", status: "in_progress" });
    const approved = await legacyIdea("Legacy approved", "approved", task.id);
    const completed = await legacyIdea("Legacy completed", "completed", task.id);
    const pendingOnTask = await legacyIdea("Legacy pending on task", "pending", task.id);
    const rejectedOnTask = await legacyIdea("Legacy rejected on task", "rejected", task.id);
    const loose = await legacyIdea("Legacy loose approved", "approved", null);
    const before = (await h.db.select().from(decisions)).length;

    await h.bootstrap.migrateIdeaLinksToDecisions();

    expect((await h.db.select().from(decisions)).length).toBe(before + 2);
    const taskPromotions = await h.db.select().from(promotions).where(eq(promotions.taskId, task.id));
    expect(taskPromotions.map((p) => p.ideaId).sort()).toEqual([approved.id, completed.id].sort());
    expect(taskPromotions[0].snapshot).toMatchObject({ slotName: "Choice" });

    // The migrated decisions are decided records marked as carried over.
    const migrated = await h.db.select().from(decisions).where(eq(decisions.id, taskPromotions[0].decisionId!));
    expect(migrated[0]).toMatchObject({ status: "decided", outcomeMode: "migrated" });

    // The task now reaches its ideas through promotions, and the idea's status follows the task.
    expect((await h.storage.getIdeasByTaskId(task.id)).map((i) => i.id).sort()).toEqual([approved.id, completed.id].sort());
    expect((await h.storage.getIdea(approved.id))?.status).toBe("in_progress");
    expect((await h.storage.getIdea(pendingOnTask.id))).toMatchObject({ status: "pending", taskId: null });
    expect((await h.storage.getIdea(rejectedOnTask.id))?.taskId).toBeNull();
    expect((await h.storage.getIdea(loose.id))?.status).toBe("pending");

    // The legacy link is emptied, so deleting a task can never take an idea with it.
    const left = await h.rawSql("SELECT COUNT(*) AS n FROM ideas WHERE task_id IS NOT NULL");
    expect(Number(left.rows[0].n)).toBe(0);
    await h.storage.deleteTask(task.id);
    expect(await h.storage.getIdea(approved.id)).toBeDefined();
    expect((await h.storage.getIdea(approved.id))?.taskId).toBeNull();
  });

  it("runs only once, and is a no-op on a database without the legacy columns", async () => {
    const { decisions } = await import("../../server/database/schema");
    const count = async () => (await h.db.select().from(decisions)).length;
    const before = await count();
    await h.bootstrap.migrateIdeaLinksToDecisions();
    expect(await count()).toBe(before);
  });
});
