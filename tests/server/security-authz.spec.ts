import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { serve } from "@hono/node-server";
import type { ServerType } from "@hono/node-server";
import type { AddressInfo } from "net";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const testDir = fileURLToPath(new URL(".", import.meta.url));
const tmpDir = path.join(testDir, ".tmp-security-authz");
const dbPath = path.join(tmpDir, "security-authz.db");

process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
// This suite exercises the classic demo-seeded install (a default project
// owned by DEFAULT_USER_ID, invitations against it, etc.) - deploymentMode
// otherwise defaults to "commercial", which skips exactly that seeding
// (server/sql-bootstrap.ts) since a real paying tenant shouldn't get a fake
// demo project. Explicit here rather than relying on that default, since
// what this suite actually wants is the selfhost/demo seeding path, not
// "whatever bootstrapDatabase() happens to default to."
process.env.DEPLOYMENT_MODE = process.env.DEPLOYMENT_MODE ?? "selfhost";
process.env.DATA_DIR = tmpDir;
process.env.DATABASE_URL = `file:${dbPath}`;
const TEST_BASE_URL = "http://127.0.0.1:4000";
process.env.BASE_URL = TEST_BASE_URL;
process.env.BETTER_AUTH_URL = process.env.BETTER_AUTH_URL ?? TEST_BASE_URL;
process.env.AUTH_DEV_AUTOLOGIN = "false";
process.env.DB_FORCE_RESEED = "false";
process.env.SEED_DEMO_PASSWORD = "demo1234";

let server: ServerType | undefined;
let baseUrl: string;
let defaultProjectId: string;
let defaultProjectOwnerId: string;

const cookieJar = new Map<string, string>();

function serializeCookies(): string | undefined {
  if (!cookieJar.size) {
    return undefined;
  }
  return Array.from(cookieJar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

function storeCookies(setCookieValues: string[]): void {
  setCookieValues.forEach((header) => {
    const [pair] = header.split(";");
    const equalsIndex = pair.indexOf("=");
    if (equalsIndex === -1) {
      return;
    }
    const name = pair.slice(0, equalsIndex).trim();
    const value = pair.slice(equalsIndex + 1).trim();
    const normalized = header.toLowerCase();
    const shouldDelete =
      value === "" ||
      normalized.includes("max-age=0") ||
      normalized.includes("expires=thu, 01 jan 1970");
    if (shouldDelete) {
      cookieJar.delete(name);
    } else {
      cookieJar.set(name, value);
    }
  });
}

async function httpRequest<T = unknown>(
  method: string,
  url: string,
  body?: unknown,
): Promise<{ response: Response; json?: T }> {
  const headers: Record<string, string> = {
    Origin: process.env.BASE_URL ?? TEST_BASE_URL,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const cookieHeader = serializeCookies();
  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }

  const response = await fetch(`${baseUrl}${url}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });

  const maybeGetSetCookie = (response.headers as unknown as {
    getSetCookie?: () => string[];
  }).getSetCookie;
  if (typeof maybeGetSetCookie === "function") {
    const cookies = maybeGetSetCookie.call(response.headers);
    if (Array.isArray(cookies) && cookies.length > 0) {
      storeCookies(cookies);
    }
  }

  let json: T | undefined = undefined;
  const contentType = response.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    json = (await response.json()) as T;
  }

  return { response, json };
}

beforeAll(async () => {
  await mkdir(tmpDir, { recursive: true });
  await rm(dbPath, { force: true });

  const [{ bootstrapDatabase }, { createApp }] = await Promise.all([
    import("../../server/sql-bootstrap"),
    import("../../server/http/app"),
  ]);

  await bootstrapDatabase();

  const app = createApp();

  await new Promise<void>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, (address) => {
      baseUrl = `http://127.0.0.1:${(address as AddressInfo).port}`;
      resolve();
    });
  });

  const { storage } = await import("../../server/storage");
  defaultProjectOwnerId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const ownedProjects = await storage.getProjectsByOwnerId(defaultProjectOwnerId);
  if (!ownedProjects.length) {
    throw new Error("No default projects found for invitation integration test.");
  }
  defaultProjectId = ownedProjects[0].id;
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }

  const { connections } = await import("../../server/db");
  if (connections.libsql) {
    await connections.libsql.close();
  }
  if (connections.pgPool) {
    await connections.pgPool.end();
  }

  await rm(tmpDir, { recursive: true, force: true });
});

describe("Authentication and task authorization", () => {
  async function signInAsDemo() {
    cookieJar.clear();
    const signIn = await httpRequest("POST", "/api/auth/sign-in/email", {
      email: "demo@example.com",
      password: "demo1234",
      rememberMe: false,
    });
    expect(signIn.response.status).toBe(200);
  }

  async function createForeignTask() {
    const { storage } = await import("../../server/storage");
    const address = await storage.createAddress({ userId: "demo-collaborator", name: "Foreign", street: "2 Private Street", city: "Test", country: "US" });
    const project = await storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Foreign project", isPublic: false });
    const phase = await storage.createPhase({ projectId: project.id, name: "Foreign phase" });
    const task = await storage.createTask({ projectId: project.id, phaseId: phase.id, name: "Foreign task" });
    return { storage, project, phase, task };
  }

  it("ignores the user header unless header auth is explicitly trusted", async () => {
    cookieJar.clear();
    const response = await fetch(`${baseUrl}/api/auth/user`, {
      headers: { "X-User-ID": defaultProjectOwnerId },
    });
    expect(response.status).toBe(401);
  });

  it("only applies allowlisted profile fields on PATCH /api/auth/user", async () => {
    await signInAsDemo();
    const before = await httpRequest<{ id: string; email: string }>("GET", "/api/auth/user");
    const patched = await httpRequest<{ id: string; email: string; emailVerified: boolean; firstName: string }>(
      "PATCH",
      "/api/auth/user",
      { firstName: "Renamed", email: "attacker@example.com", emailVerified: true, id: "someone-else" },
    );
    expect(patched.response.status).toBe(200);
    expect(patched.json?.firstName).toBe("Renamed");
    expect(patched.json?.id).toBe(before.json?.id);
    expect(patched.json?.email).toBe(before.json?.email);
  });

  it("denies task reads and writes by id to nonmembers", async () => {
    const { storage, project, phase, task } = await createForeignTask();
    await signInAsDemo();

    const denied = [
      await httpRequest("GET", `/api/tasks/${task.id}`),
      await httpRequest("PATCH", `/api/tasks/${task.id}`, { name: "Hijacked" }),
      await httpRequest("PATCH", `/api/tasks/${task.id}/visibility`, { isPublic: true }),
      await httpRequest("POST", `/api/tasks/${task.id}/archive`),
      await httpRequest("POST", `/api/tasks/${task.id}/unarchive`),
      await httpRequest("GET", `/api/phases/${phase.id}/tasks`),
      await httpRequest("GET", `/api/tasks/${task.id}/rooms`),
      await httpRequest("GET", `/api/tasks/${task.id}/photos`),
      await httpRequest("GET", `/api/tasks/${task.id}/costs`),
      await httpRequest("POST", "/api/tasks", { projectId: project.id, phaseId: phase.id, name: "Injected" }),
      await httpRequest("DELETE", `/api/tasks/${task.id}`),
    ];
    for (const { response } of denied) {
      expect(response.status).toBe(403);
    }

    const stored = await storage.getTask(task.id);
    expect(stored?.name).toBe("Foreign task");
    expect(Boolean(stored?.isPublic)).toBe(false);
    expect(Boolean(stored?.isArchived)).toBe(false);
  });

  it("denies phase, vendor, idea, floorplan and cost routes to nonmembers", async () => {
    const { storage, project, phase } = await createForeignTask();
    const vendor = await storage.createVendor({ userId: "demo-collaborator", projectId: project.id, businessName: "Foreign vendor" });
    const idea = await storage.createIdea({ projectId: project.id, title: "Foreign idea", createdById: "demo-collaborator" });
    const costItem = await storage.createCostItem({ phaseId: phase.id, category: "Foreign cost", estimatedCost: "10" });
    await signInAsDemo();

    const denied = [
      await httpRequest("PATCH", `/api/phases/${phase.id}`, { name: "Hijacked" }),
      await httpRequest("PATCH", `/api/phases/${phase.id}/visibility`, { isPublic: true }),
      await httpRequest("POST", `/api/phases/${phase.id}/archive`),
      await httpRequest("DELETE", `/api/phases/${phase.id}`),
      await httpRequest("POST", "/api/phases", { projectId: project.id, name: "Injected" }),
      await httpRequest("POST", "/api/vendors", { projectId: project.id, businessName: "Injected" }),
      await httpRequest("PATCH", `/api/vendors/${vendor.id}`, { businessName: "Hijacked" }),
      await httpRequest("DELETE", `/api/vendors/${vendor.id}`),
      await httpRequest("PATCH", `/api/ideas/${idea.id}`, { title: "Hijacked" }),
      await httpRequest("PATCH", `/api/ideas/${idea.id}/visibility`, { isPublic: true }),
      await httpRequest("DELETE", `/api/ideas/${idea.id}`),
      await httpRequest("PUT", `/api/ideas/${idea.id}/score`, { score: 5 }),
      await httpRequest("DELETE", `/api/ideas/${idea.id}/score`),
      await httpRequest("PUT", `/api/ideas/${idea.id}/categories`, { categoryIds: [] }),
      await httpRequest("PUT", `/api/ideas/${idea.id}/rooms`, { roomIds: [] }),
      await httpRequest("GET", `/api/phases/${phase.id}/ideas`),
      await httpRequest("GET", `/api/phases/${phase.id}/cost-items`),
      await httpRequest("POST", "/api/cost-items", { phaseId: phase.id, category: "Injected", estimatedCost: "1" }),
      await httpRequest("PATCH", `/api/cost-items/${costItem.id}`, { category: "Hijacked" }),
    ];
    for (const { response } of denied) {
      expect(response.status).toBe(403);
    }

    expect((await storage.getPhase(phase.id))?.name).toBe("Foreign phase");
    expect((await storage.getVendor(vendor.id))?.businessName).toBe("Foreign vendor");
    expect((await storage.getIdea(idea.id))?.title).toBe("Foreign idea");
  });

  it("does not let an edit move a phase or task into another project", async () => {
    const { storage } = await import("../../server/storage");
    await signInAsDemo();
    const task = (await storage.getTasksByProjectId(defaultProjectId))[0];
    const { project: foreign } = await createForeignTask();
    const moved = await httpRequest("PATCH", `/api/tasks/${task.id}`, { projectId: foreign.id });
    expect(moved.response.status).toBe(200);
    expect((await storage.getTask(task.id))?.projectId).toBe(defaultProjectId);
  });

  it("answers unknown API paths with a generic JSON 404, never the app's HTML", async () => {
    for (const method of ["GET", "POST", "DELETE"]) {
      const { response, json } = await httpRequest<{ message: string }>(method, "/api/does-not-exist", method === "POST" ? {} : undefined);
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(json).toMatchObject({ code: "not_found", message: "We couldn't find that." });
    }
  });

  it("reports health as up or down and nothing else", async () => {
    const { response, json } = await httpRequest("GET", "/api/status/health");
    expect(response.status).toBe(200);
    expect(json).toEqual({ status: "ok" });
  });

  describe("error responses", () => {
    async function throwingApp() {
      const { createApp } = await import("../../server/http/app");
      const { EntitlementLimitError } = await import("../../server/entitlements");
      const app = createApp();
      app.get("/__boom/db", () => {
        throw new Error('Failed query: select "id", "email" from "users" where "users"."id" = ? params: abc-123 at /srv/app/server/storage.ts:42');
      });
      app.get("/__boom/bad-json", () => {
        throw Object.assign(new Error("Malformed JSON at position 3 of /srv/app/body"), { status: 400 });
      });
      app.get("/__boom/weird-status", () => {
        throw Object.assign(new Error("connect failed"), { status: "ECONNREFUSED" });
      });
      app.get("/__boom/limit", () => {
        throw new EntitlementLimitError("This plan allows up to 1 active project. Upgrade to add more.");
      });
      return app;
    }

    it("shows people a generic message and a reference, and logs the real error once with it", async () => {
      const app = await throwingApp();
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        const response = await app.request("/__boom/db?token=secret-token", { headers: { "X-Request-Id": "req-7f3a9c21-b" } });
        const body = await response.json();
        expect(response.status).toBe(500);
        expect(body).toEqual({ code: "server_error", message: "Something went wrong on our side. Please try again.", reference: "req-7f3a9c21-b" });
        expect(JSON.stringify(body)).not.toMatch(/select|users|storage\.ts|abc-123|\/srv|secret-token/);
        expect(response.headers.get("x-request-id")).toBe("req-7f3a9c21-b");
        expect(response.headers.get("cache-control")).toBe("no-store");

        const lines = logged.mock.calls.map(([line]) => JSON.parse(String(line)));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatchObject({ level: "error", event: "request_error", requestId: "req-7f3a9c21-b", method: "GET", path: "/__boom/db", status: 500 });
        expect(lines[0].error.message).toContain("Failed query");
        expect(JSON.stringify(lines[0])).not.toContain("secret-token"); // query strings stay out of logs
      } finally {
        logged.mockRestore();
      }
    });

    it("keeps client-error statuses but not the original wording, and ignores non-HTTP statuses", async () => {
      const app = await throwingApp();
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        const bad = await app.request("/__boom/bad-json");
        expect(bad.status).toBe(400);
        expect(await bad.json()).toMatchObject({ code: "bad_request", message: "That request couldn't be understood." });
        expect(logged).not.toHaveBeenCalled(); // routine client mistakes aren't error-level noise

        const weird = await app.request("/__boom/weird-status");
        expect(weird.status).toBe(500);
        expect(await weird.json()).toMatchObject({ code: "server_error" });
      } finally {
        logged.mockRestore();
      }
    });

    it("passes plan-limit wording through with its own code", async () => {
      const app = await throwingApp();
      const response = await app.request("/__boom/limit");
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "plan_limit", message: "This plan allows up to 1 active project. Upgrade to add more." });
    });

    it("gives every response a request id, replacing unsafe caller-supplied ones", async () => {
      const app = await throwingApp();
      const generated = await app.request("/api/does-not-exist");
      expect(generated.headers.get("x-request-id")).toMatch(/^[0-9a-f]{16}$/);
      expect((await generated.json()).reference).toBe(generated.headers.get("x-request-id"));

      const hostile = await app.request("/api/does-not-exist", { headers: { "X-Request-Id": "not safe; <script>alert(1)</script>" } });
      expect(hostile.headers.get("x-request-id")).toMatch(/^[0-9a-f]{16}$/);

      const kept = await app.request("/api/does-not-exist", { headers: { "X-Request-Id": "gateway-7f3a9c21" } });
      expect(kept.headers.get("x-request-id")).toBe("gateway-7f3a9c21");
    });

    it("keeps the security headers on error responses too", async () => {
      const app = await throwingApp();
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        for (const path of ["/api/does-not-exist", "/__boom/db"]) {
          const response = await app.request(path);
          expect(response.headers.get("x-content-type-options")).toBe("nosniff");
          expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
          expect(response.headers.get("referrer-policy")).toBeTruthy();
        }
      } finally {
        logged.mockRestore();
      }
    });
  });

  it("answers a project you can't open with a coded 403 the client can recognise", async () => {
    const { project } = await createForeignTask();
    await signInAsDemo();
    const { response, json } = await httpRequest<{ code: string; message: string; reference: string }>("GET", `/api/projects/${project.id}/tasks`);
    expect(response.status).toBe(403);
    expect(json).toEqual({ code: "forbidden", message: "You don't have access to that.", reference: response.headers.get("x-request-id") });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(JSON.stringify(json)).not.toContain(project.id); // doesn't echo or confirm what was asked for

    // A project that doesn't exist looks identical, so this can't be used to probe for ids.
    const missing = await httpRequest<{ code: string; message: string }>("GET", "/api/projects/00000000-0000-0000-0000-000000000000/tasks");
    expect(missing.response.status).toBe(403);
    expect(missing.json).toMatchObject({ code: "forbidden", message: "You don't have access to that." });
  });

  describe("static files outside /assets", () => {
    async function staticApp() {
      const { serveStatic } = await import("@hono/node-server/serve-static");
      const { createApp } = await import("../../server/http/app");
      const root = path.join(tmpDir, "static-site");
      await mkdir(path.join(root, "brand"), { recursive: true });
      await mkdir(path.join(root, "audio"), { recursive: true });
      await writeFile(path.join(root, "index.html"), "<!doctype html><title>app</title>");
      await writeFile(path.join(root, "brand", "mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>');
      await writeFile(path.join(root, "brand", "email-logo.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      await writeFile(path.join(root, "audio", "paper.wav"), Buffer.from("RIFF"));
      const app = createApp({ staticAssets: serveStatic({ root: path.relative(process.cwd(), root) }) });
      // Same position server/node-entry.ts registers its page fallback in.
      app.get("*", (c) => c.html("<!doctype html><title>app</title>"));
      return app;
    }

    it("serves public/ files with the right type instead of the HTML app", async () => {
      const app = await staticApp();
      const svg = await app.request("/brand/mark.svg");
      expect(svg.status).toBe(200);
      expect(svg.headers.get("content-type")).toContain("image/svg+xml");
      expect(await svg.text()).toMatch(/^<svg /);

      expect((await app.request("/brand/email-logo.png")).headers.get("content-type")).toBe("image/png");
      expect((await app.request("/audio/paper.wav")).status).toBe(200);
    });

    it("answers a missing file with a 404, not a 200 page of HTML", async () => {
      const app = await staticApp();
      for (const missing of ["/brand/nope.svg", "/audio/nope.wav", "/favicon.ico", "/humans.txt"]) {
        const response = await app.request(missing);
        expect(response.status, missing).toBe(404);
        expect(response.headers.get("content-type"), missing).not.toContain("text/html");
      }
    });

    it("still serves the app for page routes", async () => {
      const app = await staticApp();
      for (const route of ["/", "/projects", "/showcase/3f2a9c1e-0b7d-4e55-9a41-2c6d8e7f1a90"]) {
        const response = await app.request(route);
        expect(response.status, route).toBe(200);
        expect(response.headers.get("content-type"), route).toContain("text/html");
      }
    });
  });

  describe("affiliate links on the public showcase", () => {
    const AMAZON = "https://www.amazon.com/dp/B000AFF?tag=owner-20&th=1";
    const LOOKUP = "https://lookup.test/api/affiliate/lookup";

    async function publishItemWithAffiliateLink() {
      const { storage } = await import("../../server/storage");
      const idea = await storage.createIdea({ projectId: defaultProjectId, title: "Affiliate test idea", createdById: defaultProjectOwnerId, isPublic: true });
      const item = await storage.createFeaturedItem({ ideaId: idea.id, name: "Affiliate test item", sourceUrl: AMAZON, isPublic: true });
      expect((await httpRequest("POST", `/api/projects/${defaultProjectId}/publish`, {})).response.status).toBe(200);
      return { storage, item };
    }
    const publicItems = async () => (await httpRequest<Array<{ id: string; sourceUrl: string | null; renovoteAffiliate: boolean }>>("GET", `/api/showcase/${defaultProjectId}/featured-items`)).json ?? [];

    /** Runs `body` on the free plan, with the main-site lookup answered by `answer` and every other request left alone. */
    async function onFreePlan(answer: (urls: string[]) => Response | Promise<Response>, body: () => Promise<void>) {
      const { runtimeConfig } = await import("../../server/config/runtime");
      const { clearAffiliateCaches } = await import("../../server/services/affiliate-links");
      const { db } = await import("../../server/db");
      const { affiliateLookups } = await import("../../server/database/schema");
      const realFetch = globalThis.fetch;
      const asked: string[][] = [];
      const original = { deploymentMode: runtimeConfig.deploymentMode, planTier: runtimeConfig.planTier, lookupUrl: runtimeConfig.affiliate.lookupUrl };
      vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) !== LOOKUP) return realFetch(input, init);
        const urls = JSON.parse(String(init?.body)).urls as string[];
        asked.push(urls);
        return Promise.resolve(answer(urls));
      });
      try {
        clearAffiliateCaches();
        await db.delete(affiliateLookups);
        Object.assign(runtimeConfig, { deploymentMode: "commercial", planTier: "free" });
        Object.assign(runtimeConfig.affiliate, { lookupUrl: LOOKUP });
        await body();
        return asked;
      } finally {
        await (await import("../../server/services/affiliate-links")).idleAffiliateLookups();
        vi.unstubAllGlobals();
        Object.assign(runtimeConfig, { deploymentMode: original.deploymentMode, planTier: original.planTier });
        Object.assign(runtimeConfig.affiliate, { lookupUrl: original.lookupUrl });
        clearAffiliateCaches();
      }
    }

    /** Lets the background question to the main site finish, as it would between two visitors. */
    const settle = async () => (await import("../../server/services/affiliate-links")).idleAffiliateLookups();
    const PLAIN = "https://www.amazon.com/dp/B000AFF?th=1";
    const OURS = "https://www.amazon.com/dp/B000AFF?tag=renovote-20&th=1";

    it("shows the plain product link on the free plan when RenoVote has no partner link, and keeps the saved link", async () => {
      await signInAsDemo();
      const { storage, item } = await publishItemWithAffiliateLink();
      const asked = await onFreePlan(() => Response.json({ matches: {} }), async () => {
        expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: PLAIN, renovoteAffiliate: false });
        await settle();
        expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: PLAIN, renovoteAffiliate: false });

        // RenoVote's own seeded links (flagged renovoteAffiliate) are left exactly as they are.
        expect((await publicItems()).filter((entry) => entry.renovoteAffiliate).length).toBeGreaterThan(0);
      });
      expect(asked.flat()).toContain(PLAIN);
      expect(asked.flat().join(" ")).not.toContain("owner-20"); // the owner's credit never leaves the server
      expect((await storage.getFeaturedItem(item.id))?.sourceUrl).toBe(AMAZON);
    });

    it("answers the first visitor with the plain link, and shows RenoVote's own once the main site has said it has one", async () => {
      await signInAsDemo();
      const { item } = await publishItemWithAffiliateLink();
      await onFreePlan(
        (urls) => Response.json({ matches: Object.fromEntries(urls.filter((url) => url.includes("B000AFF")).map((url) => [url, { url: OURS }])) }),
        async () => {
          // Nothing waits for the main site: the first visitor can't have its answer yet.
          expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: PLAIN, renovoteAffiliate: false });
          await settle();
          expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: OURS, renovoteAffiliate: true });
        },
      );
    });

    it("keeps showing plain links, and the whole showcase, while the main site is down", async () => {
      await signInAsDemo();
      const { item } = await publishItemWithAffiliateLink();
      await onFreePlan(() => new Response("down", { status: 503 }), async () => {
        expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: PLAIN, renovoteAffiliate: false });
        await settle();
        expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: PLAIN, renovoteAffiliate: false });
      });
    });

    it("doesn't make a visitor wait for a main site that takes minutes to answer", async () => {
      await signInAsDemo();
      const { item } = await publishItemWithAffiliateLink();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let answered = false;
      try {
        await onFreePlan(
          // A reply that arrives only when released: the "few minutes" case.
          (urls) => gate.then(() => ((answered = true), Response.json({ matches: Object.fromEntries(urls.map((url) => [url, { url: OURS }])) }))),
          async () => {
            const startedAt = Date.now();
            const served = (await publicItems()).find((entry) => entry.id === item.id);
            expect(Date.now() - startedAt).toBeLessThan(3000);
            expect(answered).toBe(false);
            expect(served).toMatchObject({ sourceUrl: PLAIN, renovoteAffiliate: false });
            release();
            await settle();
            expect((await publicItems()).find((entry) => entry.id === item.id)).toMatchObject({ sourceUrl: OURS, renovoteAffiliate: true });
          },
        );
      } finally {
        release();
      }
    });

    it("serves the link as saved on self-hosted installs, and never calls the lookup", async () => {
      await signInAsDemo();
      const { item } = await publishItemWithAffiliateLink();
      const { clearAffiliateCaches } = await import("../../server/services/affiliate-links");
      clearAffiliateCaches();
      const realFetch = globalThis.fetch;
      const lookups = vi.fn();
      vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("lookup")) lookups();
        return realFetch(input, init);
      });
      try {
        expect((await publicItems()).find((entry) => entry.id === item.id)?.sourceUrl).toBe(AMAZON);
        expect(lookups).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  it("still lets project members use their own task routes", async () => {
    const { storage } = await import("../../server/storage");
    await signInAsDemo();
    const task = (await storage.getTasksByProjectId(defaultProjectId))[0];
    expect((await httpRequest("GET", `/api/tasks/${task.id}`)).response.status).toBe(200);
    expect((await httpRequest("PATCH", `/api/tasks/${task.id}`, { description: "Updated by member" })).response.status).toBe(200);
  });
});
