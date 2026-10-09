import { beforeEach, describe, expect, test, vi } from "vitest";

function createUrl(path: string): URL {
  return new URL(`http://localhost${path}`);
}

async function request(method: string, path: string) {
  const { handleTestRequest } = await import("@/lib/testFixtures");
  const response = handleTestRequest({ method, url: createUrl(path) });
  expect(response).not.toBeNull();
  return response!;
}

describe("test fixtures", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  test("provides floorplan assets for the heritage loft address", async () => {
    const res = await request("GET", "/api/addresses/addr-heritage-loft/floorplans");
    const assets = await res.json();

    expect(Array.isArray(assets)).toBe(true);
    expect(assets.length).toBeGreaterThan(0);
    expect(assets[0]).toMatchObject({ addressId: "addr-heritage-loft" });
  });

  test("exposes public showcase data with score summaries", async () => {
    const projectRes = await request("GET", "/api/showcase/proj-heritage-kitchen");
    const project = await projectRes.json();

    expect(project).toMatchObject({ id: "proj-heritage-kitchen", isPublic: true });

    const phasesRes = await request("GET", "/api/showcase/proj-heritage-kitchen/phases");
    const phases = await phasesRes.json();

    expect(phases.map((phase: any) => phase.name)).toContain("Planning & Design");
    expect(phases.find((phase: any) => phase.name === "Finishing & Styling")).toBeUndefined();

    const ideasRes = await request("GET", "/api/showcase/proj-heritage-kitchen/ideas");
    const ideas = await ideasRes.json();

    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.every((idea: any) => typeof idea.scoreCount === "number")).toBe(true);
    expect(ideas.every((idea: any) => idea.scoreAverage === null || typeof idea.scoreAverage === "number")).toBe(true);
    // Public viewers see the summary only, never their own or anyone's individual score.
    expect(ideas.every((idea: any) => idea.myScore === null)).toBe(true);
  });

  test("filters private showcase resources and returns floorplan summary", async () => {
    const tasksRes = await request("GET", "/api/showcase/proj-heritage-kitchen/tasks");
    const tasks = await tasksRes.json();

    expect(tasks.map((task: any) => task.name)).toContain("Measure and Draft Layout");
    expect(tasks.find((task: any) => task.name === "Paint Accent Walls")).toBeUndefined();

    const costsRes = await request("GET", "/api/showcase/proj-heritage-kitchen/cost-items");
    const costItems = await costsRes.json();

    expect(costItems.map((item: any) => item.category)).toContain("Architectural Fees");
    expect(costItems.find((item: any) => item.category === "Cabinetry")).toBeUndefined();

    const floorplanRes = await request("GET", "/api/showcase/proj-heritage-kitchen/floorplan-rooms");
    const floorplan = await floorplanRes.json();

    expect(floorplan).toMatchObject({
      projectId: "proj-heritage-kitchen",
      addressId: "addr-heritage-loft",
      projectRoomCount: expect.any(Number),
      addressRoomCount: expect.any(Number),
    });
    expect(Array.isArray(floorplan.rooms)).toBe(true);
    expect(floorplan.rooms.map((room: any) => room.name)).toContain("Kitchen Core");
  });
});
