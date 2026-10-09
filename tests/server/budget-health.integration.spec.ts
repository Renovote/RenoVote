import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { budgetLines, computeBudgetHealth } from "../../server/services/budget-health";
import type { BudgetHealthLine } from "../../contracts/budget";
import { startServerHarness } from "./helpers/server-harness";

const line = (id: string, estimated: number, actual: number, phase = "Kitchen"): BudgetHealthLine => ({ id, label: id, phase, estimated, actual });
const health = (lines: BudgetHealthLine[], contingencyPercent: number | null = null, products: Array<{ purchaseStatus: string; observedPrice: unknown; currency: string }> = []) =>
  computeBudgetHealth({ projectId: "p", lines, contingencyPercent, products, now: new Date("2030-01-01T00:00:00Z") });

describe("budget health rules", () => {
  it("totals estimates and actuals and reports the variance", () => {
    const result = health([line("a", 1000, 1200), line("b", 500, 400)]);
    expect(result.totals).toEqual({ estimated: 1500, actual: 1600, variance: 100, variancePercent: 6.67 });
  });

  it("separates lines already bought from lines still only estimated", () => {
    const result = health([line("bought", 1000, 900), line("open", 700, 0), line("also open", 300, 0), line("unplanned", 0, 0)]);
    expect(result.committed).toEqual({ actual: 900, spentLines: 1 });
    expect(result.uncommitted).toEqual({ estimated: 1000, openLines: 2 });
  });

  it("ranks the biggest overages by amount, not by percentage", () => {
    const result = health([line("tiny but huge percent", 10, 25), line("big dollars", 5000, 5600), line("medium", 1000, 1300), line("fine", 800, 700), line("small over", 100, 130)]);
    expect(result.biggestOverages.map((o) => o.label)).toEqual(["big dollars", "medium", "small over"]);
    expect(result.biggestOverages[0]).toMatchObject({ over: 600, percent: 12 });
  });

  it("keeps an overage on a line that had no estimate, without a percentage", () => {
    const result = health([line("surprise", 0, 250)]);
    expect(result.biggestOverages).toEqual([expect.objectContaining({ label: "surprise", over: 250, percent: null })]);
  });

  describe("drift", () => {
    it("needs at least three bought lines before it says anything", () => {
      expect(health([line("a", 100, 120), line("b", 100, 120), line("open", 500, 0)]).drift).toBeNull();
    });

    it("spots everything running about ten percent over, and projects the rest the same way", () => {
      const result = health([line("a", 1000, 1100), line("b", 500, 550), line("c", 200, 220), line("later", 1000, 0)]);
      expect(result.drift).toMatchObject({ kind: "over", percent: 10, comparedLines: 3 });
      // Spent 1870 so far; the 1000 still to buy would be 1100 at the same drift.
      expect(result.drift!.projectedTotal).toBe(2970);
    });

    it("calls a small difference on track and reports running under", () => {
      expect(health([line("a", 100, 102), line("b", 100, 98), line("c", 100, 101)]).drift?.kind).toBe("on_track");
      expect(health([line("a", 100, 80), line("b", 100, 85), line("c", 100, 90)]).drift).toMatchObject({ kind: "under", percent: -15 });
    });

    it("ignores lines with no estimate or no spend", () => {
      const result = health([line("a", 100, 150), line("b", 100, 150), line("c", 100, 150), line("no estimate", 0, 999), line("not bought", 100, 0)]);
      expect(result.drift).toMatchObject({ comparedLines: 3, percent: 50 });
    });
  });

  describe("contingency", () => {
    it("is its own line: a share of the estimate, with overages drawing it down", () => {
      const result = health([line("a", 10000, 10500)], 15);
      expect(result.contingency).toEqual({ percent: 15, amount: 1500, used: 500, remaining: 1000, status: "ok" });
    });

    it("flags it as low when under a quarter is left, and exhausted when overspent", () => {
      expect(health([line("a", 10000, 11200)], 15).contingency).toMatchObject({ remaining: 300, status: "low" });
      expect(health([line("a", 10000, 11500)], 15).contingency).toMatchObject({ remaining: 0, status: "exhausted" });
      expect(health([line("a", 10000, 12500)], 15).contingency).toMatchObject({ remaining: -1000, status: "exhausted" });
    });

    it("is untouched while the project is under budget, and absent when not set", () => {
      expect(health([line("a", 10000, 9000)], 10).contingency).toMatchObject({ used: 0, remaining: 1000, status: "ok" });
      expect(health([line("a", 10000, 9000)], null).contingency).toBeNull();
      expect(health([line("a", 10000, 9000)], 0).contingency).toMatchObject({ amount: 0, status: "exhausted" });
    });
  });

  it("counts chosen products not yet ordered, by currency", () => {
    const result = health([], null, [
      { purchaseStatus: "chosen", observedPrice: "120.50", currency: "USD" },
      { purchaseStatus: "chosen", observedPrice: "80", currency: "USD" },
      { purchaseStatus: "chosen", observedPrice: "50", currency: "EUR" },
      { purchaseStatus: "chosen", observedPrice: null, currency: "USD" },
      { purchaseStatus: "considering", observedPrice: "999", currency: "USD" },
      { purchaseStatus: "ordered", observedPrice: "999", currency: "USD" },
    ]);
    expect(result.toOrder).toEqual({ count: 4, totalsByCurrency: { USD: 200.5, EUR: 50 } });
  });

  it("handles an empty budget without dividing by zero", () => {
    const result = health([]);
    expect(result.totals).toEqual({ estimated: 0, actual: 0, variance: 0, variancePercent: null });
    expect(result.drift).toBeNull();
    expect(result.biggestOverages).toEqual([]);
  });
});

describe("budget lines", () => {
  it("turns a phase summary into cost-item lines plus a line for its task costs", () => {
    const lines = budgetLines({
      phases: [
        {
          id: "ph", name: "Demo",
          totals: { phaseEstimate: 2000, taskActual: 2300 },
          ledger: [
            { id: "ci", type: "costItem", label: "Dumpster", amount: 400, estimated: 350 },
            { id: "tc", type: "taskCost", label: "Labour", amount: 2300, estimated: null },
          ],
        },
        { id: "empty", name: "Nothing", totals: { phaseEstimate: 0, taskActual: 0 }, ledger: [] },
      ],
    } as never);
    expect(lines).toEqual([
      { id: "ci", label: "Dumpster", phase: "Demo", estimated: 350, actual: 400 },
      { id: "phase-ph", label: "Demo (tasks)", phase: "Demo", estimated: 2000, actual: 2300 },
    ]);
  });
});

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;

describe("budget health over the API", () => {
  beforeAll(async () => {
    h = await startServerHarness("budget-health");
    await h.signInAsDemo();
  });
  afterAll(async () => {
    await h?.close();
  });

  const fresh = async () => {
    const address = await h.storage.createAddress({ userId: h.ownerId, name: "Budget house", street: "1 Budget", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: h.ownerId, addressId: address.id, name: `Budget ${Math.random()}`, isPublic: false });
    const phase = await h.storage.createPhase({ projectId: project.id, name: "Kitchen" });
    return { project, phase };
  };

  it("builds the health summary from cost items and task costs", async () => {
    const { project, phase } = await fresh();
    await h.storage.createCostItem({ phaseId: phase.id, category: "Cabinets", estimatedCost: "5000", actualCost: "5600" });
    await h.storage.createCostItem({ phaseId: phase.id, category: "Tile", estimatedCost: "1000", actualCost: "0" });
    const task = await h.storage.createTask({ projectId: project.id, phaseId: phase.id, name: "Install" });
    await h.storage.createTaskCost({ taskId: task.id, amount: "300", description: "Labour" } as never);

    const res = await h.request<any>("GET", `/api/projects/${project.id}/budget-health`);
    expect(res.response.status).toBe(200);
    expect(res.json.totals).toMatchObject({ estimated: 6000, actual: 5900 });
    expect(res.json.committed.spentLines).toBe(2);
    expect(res.json.uncommitted).toEqual({ estimated: 1000, openLines: 1 });
    expect(res.json.biggestOverages[0]).toMatchObject({ label: "Cabinets", over: 600 });
    expect(res.json.contingency).toBeNull();
  });

  it("holds a contingency as its own line once the project sets one", async () => {
    const { project, phase } = await fresh();
    await h.storage.createCostItem({ phaseId: phase.id, category: "Cabinets", estimatedCost: "10000", actualCost: "10400" });
    const set = await h.request<any>("PATCH", `/api/projects/${project.id}`, { contingencyPercent: 15 });
    expect(set.response.status, JSON.stringify(set.json)).toBe(200);
    const res = await h.request<any>("GET", `/api/projects/${project.id}/budget-health`);
    expect(res.json.contingency).toEqual({ percent: 15, amount: 1500, used: 400, remaining: 1100, status: "ok" });

    expect((await h.request("PATCH", `/api/projects/${project.id}`, { contingencyPercent: null })).response.status).toBe(200);
    expect((await h.request<any>("GET", `/api/projects/${project.id}/budget-health`)).json.contingency).toBeNull();
  });

  it("rejects a contingency outside 0 to 100 percent", async () => {
    const { project } = await fresh();
    for (const bad of [-1, 101, "lots"]) {
      expect((await h.request("PATCH", `/api/projects/${project.id}`, { contingencyPercent: bad })).response.status, String(bad)).toBe(400);
    }
    expect((await h.request("PATCH", `/api/projects/${project.id}`, { contingencyPercent: 0 })).response.status).toBe(200);
  });

  it("lets a Viewer read the health but not change the contingency", async () => {
    const address = await h.storage.createAddress({ userId: "demo-collaborator", name: "V", street: "2", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Viewer budget", isPublic: false });
    await h.storage.createProjectMember({ projectId: project.id, userId: h.ownerId, role: "viewer" });
    expect((await h.request("GET", `/api/projects/${project.id}/budget-health`)).response.status).toBe(200);
    expect((await h.request("PATCH", `/api/projects/${project.id}`, { contingencyPercent: 20 })).response.status).toBe(403);
  });

  it("denies the health summary to someone outside the project", async () => {
    const address = await h.storage.createAddress({ userId: "demo-collaborator", name: "O", street: "3", city: "T", country: "US" });
    const project = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Private budget", isPublic: false });
    expect((await h.request("GET", `/api/projects/${project.id}/budget-health`)).response.status).toBe(403);
  });

  it("counts chosen products waiting to be ordered", async () => {
    const { project } = await fresh();
    const idea = await h.storage.createIdea({ projectId: project.id, title: "Idea", createdById: h.ownerId });
    await h.storage.createFeaturedItem({ ideaId: idea.id, name: "Chosen", observedPrice: "300", purchaseStatus: "chosen" } as never);
    await h.storage.createFeaturedItem({ ideaId: idea.id, name: "Ordered", observedPrice: "999", purchaseStatus: "ordered" } as never);
    const res = await h.request<any>("GET", `/api/projects/${project.id}/budget-health`);
    expect(res.json.toOrder).toEqual({ count: 1, totalsByCurrency: { USD: 300 } });
  });

  it("never exposes the contingency on the public showcase", async () => {
    const { project } = await fresh();
    const patched = await h.request("PATCH", `/api/projects/${project.id}`, { contingencyPercent: 12, estimatedBudget: "1000", isPublic: true });
    expect(patched.response.status).toBe(200);
    const published = await h.request("POST", `/api/projects/${project.id}/publish`, {});
    expect(published.response.status, "the project must really be published for this test to mean anything").toBeLessThan(300);
    const publicRes = await h.request<any>("GET", `/api/showcase/${project.id}`);
    expect(publicRes.response.status).toBe(200);
    expect(publicRes.json?.name ?? publicRes.json?.project?.name).toBe(project.name);
    expect(JSON.stringify(publicRes.json)).not.toMatch(/contingency/i);
    const list = await h.request<any>("GET", "/api/public-projects");
    expect(list.response.status).toBe(200);
    expect(JSON.stringify(list.json)).not.toMatch(/contingency/i);
  });
});
