import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { serve } from "@hono/node-server";
import type { ServerType } from "@hono/node-server";
import type { AddressInfo } from "net";
import { mkdir, rm } from "node:fs/promises";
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
      await httpRequest("POST", "/api/votes", { ideaId: idea.id, value: 1 }),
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

  it("still lets project members use their own task routes", async () => {
    const { storage } = await import("../../server/storage");
    await signInAsDemo();
    const task = (await storage.getTasksByProjectId(defaultProjectId))[0];
    expect((await httpRequest("GET", `/api/tasks/${task.id}`)).response.status).toBe(200);
    expect((await httpRequest("PATCH", `/api/tasks/${task.id}`, { description: "Updated by member" })).response.status).toBe(200);
  });
});
