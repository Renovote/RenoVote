import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;

beforeAll(async () => {
  h = await startServerHarness("restful-authz");
  await h.signInAsDemo();
});

afterAll(async () => {
  await h?.close();
});

const OTHER = "demo-collaborator";

/** A project owned by someone else, where the signed-in demo user holds `role` (or no role at all). */
async function projectWhereIAm(role: "manager" | "collaborator" | "viewer" | null) {
  const address = await h.storage.createAddress({ userId: OTHER, name: `House ${role}`, street: "1 Test Rd", city: "Test", country: "US" });
  const project = await h.storage.createProject({ ownerId: OTHER, addressId: address.id, name: `Project ${role}`, isPublic: false });
  if (role) await h.storage.createProjectMember({ projectId: project.id, userId: h.ownerId, role });
  const phase = await h.storage.createPhase({ projectId: project.id, name: "Phase" } as any);
  const task = await h.storage.createTask({ projectId: project.id, phaseId: phase.id, name: "Task", status: "pending" } as any);
  const idea = await h.storage.createIdea({ projectId: project.id, title: "Idea", createdById: OTHER });
  return { address, project, phase, task, idea };
}

describe("project lifecycle needs an owner or manager", () => {
  it("a collaborator cannot delete the project", async () => {
    const { project } = await projectWhereIAm("collaborator");
    expect((await h.request("DELETE", `/api/projects/${project.id}`)).response.status).toBe(403);
    expect(await h.storage.getProject(project.id)).toBeDefined();
  });

  it("a collaborator cannot archive it", async () => {
    const { project } = await projectWhereIAm("collaborator");
    expect((await h.request("POST", `/api/projects/${project.id}/archive`)).response.status).toBe(403);
    expect((await h.storage.getProject(project.id))?.isArchived).toBeFalsy();
  });

  it("a collaborator cannot unarchive it", async () => {
    const { project } = await projectWhereIAm("collaborator");
    await h.storage.updateProject(project.id, { isArchived: true } as any);
    expect((await h.request("POST", `/api/projects/${project.id}/unarchive`)).response.status).toBe(403);
  });

  it("a manager can archive but not delete", async () => {
    const { project } = await projectWhereIAm("manager");
    expect((await h.request("POST", `/api/projects/${project.id}/archive`)).response.status).toBe(200);
    const other = await projectWhereIAm("manager");
    expect((await h.request("DELETE", `/api/projects/${other.project.id}`)).response.status).toBe(403);
  });

  it("the owner can still delete their own project", async () => {
    const mine = await h.storage.createProject({ ownerId: h.ownerId, addressId: h.project.addressId, name: "Disposable", isPublic: false });
    expect((await h.request("DELETE", `/api/projects/${mine.id}`)).response.status).toBe(200);
  });
});

describe("visibility overrides follow project access", () => {
  const kinds = [
    ["phases", (x: Awaited<ReturnType<typeof projectWhereIAm>>) => x.phase.id],
    ["tasks", (x: Awaited<ReturnType<typeof projectWhereIAm>>) => x.task.id],
    ["ideas", (x: Awaited<ReturnType<typeof projectWhereIAm>>) => x.idea.id],
  ] as const;

  for (const [kind, idOf] of kinds) {
    it(`${kind}: a stranger can neither read, set nor clear one`, async () => {
      const ctx = await projectWhereIAm(null);
      const url = `/api/${kind}/${idOf(ctx)}/visibility-override`;
      expect((await h.request("GET", url)).response.status).toBe(403);
      expect((await h.request("PUT", url, { isPublic: true })).response.status).toBe(403);
      expect((await h.request("DELETE", url)).response.status).toBe(403);
    });

    it(`${kind}: a viewer can read but not change one`, async () => {
      const ctx = await projectWhereIAm("viewer");
      const url = `/api/${kind}/${idOf(ctx)}/visibility-override`;
      expect((await h.request("GET", url)).response.status).toBe(200);
      expect((await h.request("PUT", url, { isPublic: true })).response.status).toBe(403);
      expect((await h.request("DELETE", url)).response.status).toBe(403);
    });

    it(`${kind}: a collaborator can change one`, async () => {
      const ctx = await projectWhereIAm("collaborator");
      const url = `/api/${kind}/${idOf(ctx)}/visibility-override`;
      expect((await h.request("PUT", url, { isPublic: true })).response.status).toBe(200);
      expect((await h.request("DELETE", url)).response.status).toBe(200);
    });
  }
});

describe("address floorplans", () => {
  it("a stranger cannot list them", async () => {
    const { address } = await projectWhereIAm(null);
    expect((await h.request("GET", `/api/addresses/${address.id}/floorplans`)).response.status).toBe(403);
  });

  it("someone with access to a project at the address can", async () => {
    const { address } = await projectWhereIAm("viewer");
    expect((await h.request("GET", `/api/addresses/${address.id}/floorplans`)).response.status).toBe(200);
  });

  it("an unknown address is still a 404", async () => {
    expect((await h.request("GET", "/api/addresses/nope/floorplans")).response.status).toBe(404);
  });
});

describe("task rooms", () => {
  async function taskRoom(role: "viewer" | "collaborator" | null) {
    const ctx = await projectWhereIAm(role);
    const room = await h.storage.createFloorplanRoom({ addressId: ctx.address.id, projectId: ctx.project.id, name: "Room", x: "10", y: "10" } as any);
    const link = await h.storage.createTaskRoom({ taskId: ctx.task.id, roomId: room.id });
    return link;
  }

  it("a stranger or a viewer cannot unlink one", async () => {
    expect((await h.request("DELETE", `/api/task-rooms/${(await taskRoom(null)).id}`)).response.status).toBe(403);
    expect((await h.request("DELETE", `/api/task-rooms/${(await taskRoom("viewer")).id}`)).response.status).toBe(403);
  });

  it("a collaborator can", async () => {
    expect((await h.request("DELETE", `/api/task-rooms/${(await taskRoom("collaborator")).id}`)).response.status).toBe(200);
  });
});
