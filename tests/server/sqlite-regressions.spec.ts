import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;

beforeAll(async () => {
  h = await startServerHarness("sqlite-regressions");
  await h.signInAsDemo();
});

afterAll(async () => {
  await h?.close();
});

describe("visibility settings can be saved more than once on SQLite and D1", () => {
  it("accepts a second save, where booleans come back from the database as 0 and 1", async () => {
    const url = `/api/projects/${h.project.id}/visibility-settings`;
    expect((await h.request("PUT", url, { showVendorsPublic: true })).response.status).toBe(200);
    const second = await h.request<any>("PUT", url, { showCostItemsPublic: true });
    expect(second.response.status).toBe(200);
    // The first save is kept, and booleans leave the route as booleans or 0/1, never lost.
    expect(Boolean(second.json.showVendorsPublic)).toBe(true);
    expect(Boolean(second.json.showCostItemsPublic)).toBe(true);
  });
});

describe("draft snapshots carry a description", () => {
  it("creates and lists them", async () => {
    const url = `/api/projects/${h.project.id}/draft-snapshots`;
    const created = await h.request<any>("POST", url, { name: "Before the kitchen", description: "Safe point" });
    expect(created.response.status).toBe(200);
    expect(created.json.description).toBe("Safe point");
    const list = await h.request<any[]>("GET", url);
    expect(list.response.status).toBe(200);
    expect(list.json!.some((snapshot) => snapshot.id === created.json.id)).toBe(true);
  });

  it("adds the column to a table made before it existed", async () => {
    await h.rawSql("DROP TABLE draft_snapshots");
    await h.rawSql(
      "CREATE TABLE draft_snapshots (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))), project_id TEXT NOT NULL, name TEXT NOT NULL, snapshot TEXT NOT NULL, saved_by TEXT NOT NULL, created_at TEXT DEFAULT (CURRENT_TIMESTAMP), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE, FOREIGN KEY (saved_by) REFERENCES users(id) ON DELETE CASCADE)",
    );
    await h.bootstrap.bootstrapDatabase();
    const created = await h.request<any>("POST", `/api/projects/${h.project.id}/draft-snapshots`, { name: "After upgrade", description: "Works" });
    expect(created.response.status).toBe(200);
  });
});
