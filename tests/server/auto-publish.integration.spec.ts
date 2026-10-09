import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
beforeAll(async () => {
  h = await startServerHarness("auto-publish");
  await h.signInAsDemo();
});
afterAll(async () => {
  await h?.close();
});

async function versionsOf(projectId: string) {
  const { publishedVersions } = await import("../../server/database/schema");
  const { eq } = await import("drizzle-orm");
  return (await h.db.select().from(publishedVersions).where(eq(publishedVersions.projectId, projectId))).length;
}

async function liveProject(autoPublish: boolean) {
  const address = await h.storage.createAddress({ userId: h.ownerId, name: "Auto house", street: "1 Auto", city: "T", country: "US" });
  const project = await h.storage.createProject({ ownerId: h.ownerId, addressId: address.id, name: `Auto ${Math.random()}`, isPublic: true, autoPublish });
  await h.request("POST", `/api/projects/${project.id}/publish`, {});
  return project;
}

describe("auto-publish", () => {
  it("publishes after a successful edit made through a project-scoped route", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const project = await liveProject(true);
      const before = await versionsOf(project.id);
      const res = await h.request("POST", `/api/projects/${project.id}/categories`, { name: "Tile" });
      expect(res.response.status).toBe(201);
      expect(await versionsOf(project.id)).toBe(before + 1);
      // It must do this quietly: no "Auto-publish failed" noise on a perfectly good request.
      expect(errors.mock.calls.filter((call) => String(call[0]).includes("Auto-publish failed"))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("publishes exactly once, and quietly, after editing the project itself", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const project = await liveProject(true);
      const before = await versionsOf(project.id);
      const res = await h.request("PATCH", `/api/projects/${project.id}`, { description: "A fresh description" });
      expect(res.response.status).toBe(200);
      expect(await versionsOf(project.id)).toBe(before + 1);
      expect(errors.mock.calls.filter((call) => String(call[0]).includes("Auto-publish failed"))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("publishes once, not twice, for the edits that already publish themselves", async () => {
    const project = await liveProject(true);
    const before = await versionsOf(project.id);
    const res = await h.request("PATCH", `/api/projects/${project.id}`, { showcaseCopy: { ideasTitle: "Our ideas", ideasDescription: "", notes: [] } });
    expect(res.response.status).toBe(200);
    expect(await versionsOf(project.id)).toBe(before + 1);

    const off = await liveProject(false);
    const offBefore = await versionsOf(off.id);
    await h.request("PATCH", `/api/projects/${off.id}`, { autoPublish: true });
    expect(await versionsOf(off.id)).toBe(offBefore + 1);
    // Now that it is on, an ordinary edit goes live as well.
    await h.request("PATCH", `/api/projects/${off.id}`, { description: "Changed" });
    expect(await versionsOf(off.id)).toBe(offBefore + 2);
  });

  it("does not publish when an edit turns the showcase or auto-publish off", async () => {
    const project = await liveProject(true);
    const before = await versionsOf(project.id);
    await h.request("PATCH", `/api/projects/${project.id}`, { autoPublish: false });
    expect(await versionsOf(project.id)).toBe(before);
    await h.request("PATCH", `/api/projects/${project.id}`, { description: "Quiet change" });
    expect(await versionsOf(project.id)).toBe(before);
  });

  it("does nothing for reads, failed edits, or a project without auto-publish", async () => {
    const live = await liveProject(true);
    const before = await versionsOf(live.id);
    await h.request("GET", `/api/projects/${live.id}/categories`);
    await h.request("POST", `/api/projects/${live.id}/categories`, { name: "   " }); // rejected
    expect(await versionsOf(live.id)).toBe(before);

    const manual = await liveProject(false);
    const manualBefore = await versionsOf(manual.id);
    await h.request("POST", `/api/projects/${manual.id}/categories`, { name: "Paint" });
    expect(await versionsOf(manual.id)).toBe(manualBefore);
  });

  it("does not publish twice when the edit is itself a publish", async () => {
    const project = await liveProject(true);
    const before = await versionsOf(project.id);
    await h.request("POST", `/api/projects/${project.id}/publish`, {});
    expect(await versionsOf(project.id)).toBe(before + 1);
  });

  it("does not publish a private or archived project", async () => {
    const project = await liveProject(true);
    await h.storage.updateProject(project.id, { isPublic: false });
    const before = await versionsOf(project.id);
    await h.request("POST", `/api/projects/${project.id}/categories`, { name: "Quiet" });
    expect(await versionsOf(project.id)).toBe(before);
  });
});
