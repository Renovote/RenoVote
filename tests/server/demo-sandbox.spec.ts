import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, like } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

// The public demo workspace: no login, a private copy per visitor.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-sandbox-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.SEED_PROFILE = "demo";
process.env.NODE_ENV = "test";
process.env.AUTH_JWT_SECRET = "demo-test-secret-not-real";
process.env.BASE_URL = "https://demo.example.test";
process.env.BETTER_AUTH_URL = "https://demo.example.test";

let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
let sandbox: typeof import("../../server/services/demo-sandbox");
let policy: typeof import("../../server/config/demo-sandbox-policy");
let dbm: typeof import("../../server/db");
let schema: typeof import("../../server/database/schema");

beforeAll(async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  await bootstrapDatabase();
  const { createApp } = await import("../../server/http/app");
  app = createApp();
  sandbox = await import("../../server/services/demo-sandbox");
  policy = await import("../../server/config/demo-sandbox-policy");
  dbm = await import("../../server/db");
  schema = await import("../../server/database/schema");
});
afterAll(async () => {
  dbm?.connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

/** One browser: carries its own cookies between requests, as a real visitor's would. */
function visitor(initialCookie?: string) {
  let cookie = initialCookie ?? "";
  async function call(method: string, url: string, body?: unknown) {
    const headers: Record<string, string> = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await app.request(`https://demo.example.test${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = (response.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const line of set) {
      const pair = line.split(";")[0];
      const [name] = pair.split("=");
      cookie = [...cookie.split("; ").filter((c) => c && !c.startsWith(`${name}=`)), pair].join("; ");
    }
    const json = await response.json().catch(() => undefined);
    return { status: response.status, json: json as any, setCookie: set };
  }
  return { call, get cookie() { return cookie; } };
}

const kitchenOf = (projects: any[]) => projects.find((project) => project.name !== "Cedar Lane Primary Bathroom")!;

async function firstProject(v: ReturnType<typeof visitor>) {
  const { json } = await v.call("GET", "/api/projects");
  // The copy holds two houses; the kitchen is the one these tests are about.
  return (json as any[]).find((project) => project.id && project.addressId && project.name !== "Cedar Lane Primary Bathroom")!;
}

/**
 * A visitor who has been given a copy directly, for tests that are not about
 * the front door. Earlier tests have used up this minute's quota, and a visitor
 * turned away at the door is shown the shared demo, which would make a test
 * about "their copy" quietly test the wrong thing.
 */
async function visitorWithCopy() {
  const room = { maxActive: 10_000, maxPerMinute: 10_000, lifetimeMs: policy.SANDBOX_LIFETIME_MS };
  const created = await sandbox.createSandbox(Date.now(), room);
  if (!created.ok) throw new Error("no copy");
  const v = visitor(`rv_demo=${created.token}`);
  const project = await firstProject(v);
  expect(String(project.ownerId).startsWith("dv-"), "this must be a visitor's own copy").toBe(true);
  return { v, project, userId: created.userId };
}

describe("arriving at the demo", () => {
  it("gives a new visitor their own copy, already signed in, with no login", async () => {
    const v = visitor();
    const start = await v.call("POST", "/api/demo/start");
    expect(start.status).toBe(200);
    expect(start.json.mode).toBe("sandbox");
    const status = await v.call("GET", "/api/session/status");
    expect(status.status).toBe(200);
    expect(status.json.authenticated).toBe(true);
    expect(status.json.demoMode).toBe("sandbox");
    expect(status.json.user.id.startsWith("dv-")).toBe(true);
    expect(status.json.features.demo).toBe(true);
    expect(status.json.features.billing).toBe(false);
    expect(start.setCookie.some((c) => c.startsWith("rv_demo="))).toBe(true);
    expect(start.setCookie.join(";")).toContain("Secure");
    expect(start.setCookie.join(";")).toContain("HttpOnly");

    const project = await firstProject(v);
    expect(project.name).toBe("Maple Street Kitchen Remodel");
  });

  it("reading the status makes no copy: a GET changes nothing", async () => {
    const before = await sandbox.countSandboxes(Date.now());
    const v = visitor();
    const status = await v.call("GET", "/api/session/status");
    expect(status.json.user.id).toBe("demo-user");
    expect(status.json.demoMode).toBe("shared");
    expect(status.setCookie).toEqual([]);
    expect((await sandbox.countSandboxes(Date.now())).active).toBe(before.active);
  });

  it("is the same copy on the next request", async () => {
    const v = visitor();
    await v.call("POST", "/api/demo/start");
    const first = await v.call("GET", "/api/session/status");
    const second = await v.call("GET", "/api/session/status");
    expect(second.json.user.id).toBe(first.json.user.id);
    expect(second.setCookie).toEqual([]);
    // Asking again does not make another copy.
    const again = await v.call("POST", "/api/demo/start");
    expect(again.setCookie).toEqual([]);
    expect((await v.call("GET", "/api/session/status")).json.user.id).toBe(first.json.user.id);
  });

  it("gets none of the beginner starter", async () => {
    const v = visitor();
    await v.call("POST", "/api/demo/start");
    const user = await v.call("GET", "/api/auth/user");
    expect(user.status).toBe(200);
    const addresses = await dbm.db.select().from(schema.addresses);
    expect(addresses.map((a: any) => a.name)).not.toContain("Example Address");
  });

  it("tells the visitor when their copy ends", async () => {
    const v = visitor();
    await v.call("POST", "/api/demo/start");
    const { json } = await v.call("GET", "/api/demo/session");
    expect(json.mode).toBe("sandbox");
    expect(json.lifetimeMs).toBe(policy.SANDBOX_LIFETIME_MS);
    expect(json.expiresAt - json.serverNow).toBeGreaterThan(policy.SANDBOX_LIFETIME_MS - 60_000);
    expect(json.expiresAt - json.serverNow).toBeLessThanOrEqual(policy.SANDBOX_LIFETIME_MS);
  });
});

describe("changes stay private", () => {
  it("lets a visitor change their copy and shows nobody else", async () => {
    const a = visitor();
    const b = visitor();
    await a.call("POST", "/api/demo/start");
    await b.call("POST", "/api/demo/start");
    const projectA = await firstProject(a);
    const projectB = await firstProject(b);
    expect(projectA.id).not.toBe(projectB.id);

    const rename = await a.call("PATCH", `/api/projects/${projectA.id}`, { name: "Alex's kitchen" });
    expect(rename.status).toBe(200);

    expect((await firstProject(a)).name).toBe("Alex's kitchen");
    expect((await firstProject(b)).name).toBe("Maple Street Kitchen Remodel");

    // And B cannot reach A's copy by its id.
    const stolen = await b.call("PATCH", `/api/projects/${projectA.id}`, { name: "hijacked" });
    expect(stolen.status).toBeGreaterThanOrEqual(400);
    expect((await firstProject(a)).name).toBe("Alex's kitchen");
  });

  it("never changes the shared demo", async () => {
    const a = visitor();
    await a.call("POST", "/api/demo/start");
    const projectA = await firstProject(a);
    await a.call("PATCH", `/api/projects/${projectA.id}`, { name: "Alex's kitchen" });

    const crawler = visitor();
    const { json } = await crawler.call("GET", "/api/projects");
    expect(kitchenOf(json).name).toBe("Maple Street Kitchen Remodel");
    expect(kitchenOf(json).ownerId).toBe("demo-user");
  });
});

describe("the shared view, for anything that arrives without a copy", () => {
  it("can read the whole demo", async () => {
    const crawler = visitor();
    const projects = await crawler.call("GET", "/api/projects");
    expect(projects.status).toBe(200);
    const project = kitchenOf(projects.json);
    expect((await crawler.call("GET", `/api/projects/${project.id}`)).status).toBe(200);
  });

  it("makes no copy for a crawler that never asks who it is", async () => {
    const before = await sandbox.countSandboxes(Date.now());
    const crawler = visitor();
    for (let i = 0; i < 5; i++) await crawler.call("GET", "/api/projects");
    expect((await sandbox.countSandboxes(Date.now())).active).toBe(before.active);
  });

  it("cannot change anything", async () => {
    const crawler = visitor();
    const project = kitchenOf((await crawler.call("GET", "/api/projects")).json);
    const attempt = await crawler.call("PATCH", `/api/projects/${project.id}`, { name: "defaced" });
    expect(attempt.status).toBe(403);
    expect(attempt.json.code).toBe("demo_shared_readonly");
    expect(kitchenOf((await crawler.call("GET", "/api/projects")).json).name).toBe("Maple Street Kitchen Remodel");
  });

  it("lists both houses in a visitor's address switcher", async () => {
    const { v: mine, userId } = await visitorWithCopy();
    const names = (await mine.call("GET", "/api/addresses")).json.map((address: { name: string }) => address.name);
    expect(names).toEqual(["Cedar Lane Cottage", "Maple Street House"]);
    // Leave no copy behind: later tests count copies against the real limits.
    await sandbox.deleteSandbox(userId);
  });

  it("thanks the shared view for a rating without saving it", async () => {
    const crawler = visitor();
    const [idea] = await dbm.db.select().from(schema.ideas).where(eq(schema.ideas.title, "Appliance Selection"));
    const before = (await dbm.db.select().from(schema.ideaScores)).length;
    const rated = await crawler.call("PUT", `/api/ideas/${idea.id}/score`, { score: 9 });
    expect(rated.status).toBe(200);
    expect(rated.json).toMatchObject({ saved: false, demo: true, code: "demo_rating_thanks" });
    expect(rated.json.message).toContain("demo");
    expect((await dbm.db.select().from(schema.ideaScores)).length).toBe(before);
    // Anything else is still refused.
    expect((await crawler.call("PATCH", `/api/ideas/${idea.id}`, { title: "x" })).status).toBe(403);
  });

  it("does not believe a forged or foreign cookie", async () => {
    const forged = policy.signSandboxToken("dv-000000000-forged", Date.now() + 3_600_000, "some-other-secret");
    const v = visitor(`rv_demo=${forged}`);
    const projects = await v.call("GET", "/api/projects");
    expect(projects.json[0].ownerId).toBe("demo-user");
    const attempt = await v.call("PATCH", `/api/projects/${projects.json[0].id}`, { name: "x" });
    expect(attempt.status).toBe(403);
  });
});

describe("what stays off, even in a private copy", () => {
  async function inCopy() {
    const v = visitor();
    await v.call("POST", "/api/demo/start");
    return { v, project: await firstProject(v) };
  }

  it("refuses invitations, members and email", async () => {
    const { v, project } = await inCopy();
    for (const [method, url, body] of [
      ["POST", `/api/projects/${project.id}/invitations`, { email: "someone@example.com", role: "collaborator" }],
      ["DELETE", `/api/projects/${project.id}/members/demo-collaborator`, undefined],
      ["POST", `/api/addresses/${project.addressId}/invitations`, { email: "someone@example.com" }],
    ] as const) {
      const response = await v.call(method, url, body);
      expect(response.status, `${method} ${url}`).toBe(403);
      expect(response.json.code).toBe("demo_blocked");
    }
  });

  it("has no sign-in, sign-up or sign-out", async () => {
    const { v } = await inCopy();
    for (const [method, url] of [
      ["POST", "/api/auth/sign-in/email"],
      ["POST", "/api/auth/sign-up/email"],
      ["POST", "/api/auth/sign-out"],
      ["POST", "/api/auth/backup-login"],
      ["PATCH", "/api/auth/user"],
    ] as const) {
      const response = await v.call(method, url, {});
      expect(response.status, `${method} ${url}`).toBe(403);
      expect(response.json.code).toBe("demo_auth");
    }
  });
});

describe("starting over", () => {
  /** A visitor who has been here a minute: the copy's age is in its id, so back-date a real one. */
  async function settledVisitor() {
    const created = await sandbox.createSandbox(Date.now() - 60_000, { maxActive: 1000, maxPerMinute: 1000, lifetimeMs: policy.SANDBOX_LIFETIME_MS });
    if (!created.ok) throw new Error("no copy");
    return visitor(`rv_demo=${created.token}`);
  }

  it("makes a brand-new copy wait a few seconds, so resets cannot be looped", async () => {
    const v = visitor();
    await v.call("POST", "/api/demo/start");
    const tooSoon = await v.call("POST", "/api/demo/reset");
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.json.retryAfterMs).toBeGreaterThan(0);
    // Still their copy: nothing was made or removed.
    expect((await v.call("GET", "/api/session/status")).json.user.id.startsWith("dv-")).toBe(true);
  });

  it("replaces a visitor's copy with a fresh one and removes the old", async () => {
    const v = await settledVisitor();
    await v.call("POST", "/api/demo/start");
    const first = await v.call("GET", "/api/session/status");
    const oldId = first.json.user.id as string;
    const project = await firstProject(v);
    await v.call("PATCH", `/api/projects/${project.id}`, { name: "Mine" });

    const reset = await v.call("POST", "/api/demo/reset");
    expect(reset.status).toBe(200);
    expect(reset.json.mode).toBe("sandbox");
    expect(reset.setCookie.some((c) => c.startsWith("rv_demo="))).toBe(true);

    const now = await v.call("GET", "/api/session/status");
    expect(now.json.user.id).not.toBe(oldId);
    expect((await firstProject(v)).name).toBe("Maple Street Kitchen Remodel");

    // The old copy and everything under it is gone, by cascade.
    expect(await dbm.db.select().from(schema.users).where(eq(schema.users.id, oldId))).toHaveLength(0);
    expect(await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, oldId))).toHaveLength(0);
  });

  it("lets someone viewing the shared demo ask for a copy", async () => {
    const v = visitor();
    expect((await v.call("GET", "/api/projects")).json[0].ownerId).toBe("demo-user");
    const reset = await v.call("POST", "/api/demo/reset");
    expect(reset.status).toBe(200);
    expect(reset.json.mode).toBe("sandbox");
    const project = await firstProject(v);
    expect((await v.call("PATCH", `/api/projects/${project.id}`, { name: "Mine now" })).status).toBe(200);
  });
});

describe("copies expire and are cleaned up", () => {
  const hours = (n: number) => n * 60 * 60 * 1000;
  // Not about the caps: the earlier tests have made a dozen copies this minute.
  const roomy = () => ({ maxActive: 1000, maxPerMinute: 1000, lifetimeMs: policy.SANDBOX_LIFETIME_MS });

  it("removes a copy, and everything under it, once its time is up", async () => {
    const past = Date.now() - hours(5);
    const created = await sandbox.createSandbox(past, roomy());
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, created.userId))).toHaveLength(2);

    const purged = await sandbox.purgeExpiredSandboxes(Date.now(), { limit: 50 });
    expect(purged).toBeGreaterThanOrEqual(1);
    expect(await dbm.db.select().from(schema.users).where(eq(schema.users.id, created.userId))).toHaveLength(0);
    expect(await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, created.userId))).toHaveLength(0);
  });

  it("leaves copies that are still alive alone, and never touches the real accounts", async () => {
    const live = await sandbox.createSandbox(Date.now(), roomy());
    expect(live.ok).toBe(true);
    await sandbox.purgeExpiredSandboxes(Date.now(), { limit: 100 });
    if (live.ok) expect(await dbm.db.select().from(schema.users).where(eq(schema.users.id, live.userId))).toHaveLength(1);
    expect(await dbm.db.select().from(schema.users).where(eq(schema.users.id, "demo-user"))).toHaveLength(1);
    expect(await dbm.db.select().from(schema.users).where(eq(schema.users.id, "demo-collaborator"))).toHaveLength(1);
    expect(await sandbox.deleteSandbox("demo-user")).toBe(false);
  });

  it("treats an expired cookie as no cookie", async () => {
    const created = await sandbox.createSandbox(Date.now(), roomy());
    if (!created.ok) throw new Error("no copy");
    const stale = policy.signSandboxToken(created.userId, Date.now() - 1000, "demo-test-secret-not-real");
    const v = visitor(`rv_demo=${stale}`);
    const projects = await v.call("GET", "/api/projects");
    expect(projects.json[0].ownerId).toBe("demo-user");
  });
});

describe("caps", () => {
  it("stops making copies at capacity, and when they are made too fast", async () => {
    const alive = (await sandbox.countSandboxes(Date.now())).active;
    const tight = { maxActive: alive + 1, maxPerMinute: 1000, lifetimeMs: policy.SANDBOX_LIFETIME_MS };
    expect((await sandbox.createSandbox(Date.now(), tight)).ok).toBe(true);
    expect(await sandbox.createSandbox(Date.now(), tight)).toEqual({ ok: false, reason: "capacity" });

    const slow = { maxActive: 1000, maxPerMinute: 1, lifetimeMs: policy.SANDBOX_LIFETIME_MS };
    expect(await sandbox.createSandbox(Date.now(), slow)).toEqual({ ok: false, reason: "rate" });
  });

  it("falls back to the shared view for a visitor who cannot be given a copy", async () => {
    const real = await import("../../server/services/demo-sandbox");
    const spy = vi.spyOn(real, "createSandbox").mockResolvedValue({ ok: false, reason: "capacity" });
    const v = visitor();
    await v.call("POST", "/api/demo/start");
    const status = await v.call("GET", "/api/session/status");
    expect(status.json.authenticated).toBe(true);
    expect(status.json.user.id).toBe("demo-user");
    expect(status.json.demoMode).toBe("shared");
    spy.mockRestore();
  });
});

describe("the public side of the demo", () => {
  it("keeps a visitor's copy private and unpublished: the public side is the one static showcase", async () => {
    const { project } = await visitorWithCopy();
    expect(Boolean(project.isPublic)).toBe(false);
    const [address] = await dbm.db.select().from(schema.addresses).where(eq(schema.addresses.id, project.addressId));
    expect(Boolean(address.isPublic)).toBe(false);
    const published = await dbm.db.select().from(schema.publishedVersions).where(eq(schema.publishedVersions.projectId, project.id));
    expect(published).toHaveLength(0);
  });

  it("has the showcase settings on, so the visitor's own preview shows everything", async () => {
    const { project } = await visitorWithCopy();
    const settings = await dbm.db.select().from(schema.projectVisibilitySettings).where(eq(schema.projectVisibilitySettings.projectId, project.id));
    expect(settings).toHaveLength(1);
    for (const flag of ["showTasksPublic", "showIdeasPublic", "showPhasesPublic", "showPricesPublic", "showFloorplanPublic"] as const) {
      expect(Boolean((settings[0] as any)[flag]), flag).toBe(true);
    }
  });

  it("never lets a visitor's edits reach what the public sees", async () => {
    const { v, project: mine } = await visitorWithCopy();
    expect((await v.call("PATCH", `/api/projects/${mine.id}`, { name: "Alex's secret kitchen" })).status).toBe(200);

    const anyone = visitor();
    // Nothing of theirs is public: no page by their id, nothing in either listing.
    expect((await anyone.call("GET", `/api/showcase/${mine.id}`)).status).toBe(404);
    const listed = JSON.stringify([(await anyone.call("GET", "/api/public-addresses")).json, (await anyone.call("GET", "/api/public-projects")).json]);
    expect(listed).not.toContain("Alex's secret kitchen");
    expect(listed).not.toContain(mine.id);
  });

  it("still shows the shared demo, unchanged, to everyone", async () => {
    const anyone = visitor();
    const shared = kitchenOf(await dbm.db.select().from(schema.projects).where(eq(schema.projects.ownerId, "demo-user")));
    expect(Boolean(shared.isPublic)).toBe(true);
    const projects = (await anyone.call("GET", "/api/public-projects")).json as any[];
    expect(projects.map((p) => p.id)).toContain(shared.id);
    expect((await anyone.call("GET", `/api/showcase/${shared.id}`)).status).toBe(200);
  });

  // If a visitor does publish their copy, it must not turn up in the gallery.
  it("keeps even a published copy out of the public listings", async () => {
    const { v, project: mine, userId } = await visitorWithCopy();
    const { publishProjectVersion } = await import("../../server/services/project-publish");
    await dbm.db.update(schema.addresses).set({ isPublic: true }).where(eq(schema.addresses.id, mine.addressId));
    await dbm.db.update(schema.projects).set({ isPublic: true }).where(eq(schema.projects.id, mine.id));
    await publishProjectVersion(mine.id, userId, "Published by the visitor");

    const anyone = visitor();
    // Their page opens by its link ...
    expect((await anyone.call("GET", `/api/showcase/${mine.id}`)).status).toBe(200);
    // ... and is in neither listing.
    const addresses = (await anyone.call("GET", "/api/public-addresses")).json as any[];
    expect(addresses.flatMap((a) => (a.projects ?? []).map((p: any) => p.id))).not.toContain(mine.id);
    expect(((await anyone.call("GET", "/api/public-projects")).json as any[]).map((p) => p.id)).not.toContain(mine.id);
    void v;
  });
});

describe("plan limits", () => {
  it("does not run out of projects however many copies exist", async () => {
    const { getEntitlements, DEMO_ENTITLEMENTS, countActiveProjects } = await import("../../server/entitlements");
    const { ENTITLEMENT_LIMITS } = await import("../../contracts/entitlements");
    expect(getEntitlements()).toBe(DEMO_ENTITLEMENTS);
    expect(getEntitlements().maxActiveProjects).toBe(Infinity);
    // Bounded where it matters: uploads and the size of a single project.
    expect(Number.isFinite(getEntitlements().storageBytes)).toBe(true);
    expect(Number.isFinite(getEntitlements().maxItemsPerProject)).toBe(true);

    // More copies than even the top plan allows projects in a workspace.
    const room = { maxActive: 10_000, maxPerMinute: 10_000, lifetimeMs: policy.SANDBOX_LIFETIME_MS };
    const target = ENTITLEMENT_LIMITS.business.maxActiveProjects + 5;
    while ((await countActiveProjects()) <= target) {
      expect((await sandbox.createSandbox(Date.now(), room)).ok).toBe(true);
    }

    // The caps are doing their job after fifty-odd copies in one minute, so
    // this visitor is handed theirs directly rather than through the front door.
    const own = await sandbox.createSandbox(Date.now(), room);
    if (!own.ok) throw new Error("no copy");
    const v = visitor(`rv_demo=${own.token}`);
    const mine = await firstProject(v);
    const created = await v.call("POST", "/api/projects", { name: "My second project", addressId: mine.addressId });
    expect(created.status, JSON.stringify(created.json)).toBeLessThan(300);
  });
});
