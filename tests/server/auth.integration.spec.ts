import { beforeAll, afterAll, describe, expect, it } from "vitest";
import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const testDir = fileURLToPath(new URL(".", import.meta.url));
const tmpDir = path.join(testDir, ".tmp");
const dbPath = path.join(tmpDir, "auth-integration.db");

process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.DATA_DIR = tmpDir;
process.env.DATABASE_URL = `file:${dbPath}`;
const TEST_BASE_URL = "http://127.0.0.1:4000";
process.env.BASE_URL = TEST_BASE_URL;
process.env.BETTER_AUTH_URL = process.env.BETTER_AUTH_URL ?? TEST_BASE_URL;
process.env.AUTH_DEV_AUTOLOGIN = "false";
process.env.DB_FORCE_RESEED = "false";
process.env.SEED_DEMO_PASSWORD = "demo1234";

let server: Server | undefined;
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

  const [{ bootstrapDatabase }, { registerRoutes }] = await Promise.all([
    import("../../server/sql-bootstrap"),
    import("../../server/routes"),
  ]);

  await bootstrapDatabase();

  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  server = await registerRoutes(app);

  await new Promise<void>((resolve) => {
    server!.listen(0, "127.0.0.1", () => {
      const address = server!.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${address.port}`;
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

describe("Better Auth email flow", () => {
  it("seeds named demolition and kitchen-remodeling vendors", async () => {
    const { storage } = await import("../../server/storage");
    const vendors = await storage.getVendorsByProjectId(defaultProjectId);
    expect(vendors.some((vendor) => vendor.businessName === "Demo Vendor" || vendor.businessName === "BrightSpark Electric")).toBe(false);
    expect(vendors).toEqual(expect.arrayContaining([
      expect.objectContaining({
        businessName: "ClearSite Demolition",
        email: "hello@clearsite.example.com",
        logoUrl: "/assets/images/ClearSite_Demolition_logo.jpeg",
        description: expect.stringContaining("demolition"),
      }),
      expect.objectContaining({
        businessName: "Northline Kitchens",
        email: "kitchens@example.com",
        logoUrl: "/assets/images/Northline_Kitchens_logo.jpeg",
        description: expect.stringContaining("cabinet placement"),
      }),
    ]));
  });
  it("serves public address cards without account or location metadata", async () => {
    const response = await fetch(`${baseUrl}/api/public-addresses`);
    expect(response.status).toBe(200);
    const addresses = await response.json();
    expect(addresses.length).toBeGreaterThan(0);
    for (const address of addresses) {
      expect(Object.keys(address).sort()).toEqual(["city", "country", "id", "name", "projects", "state", "street", "zipCode"]);
      expect(address.projects.length).toBeGreaterThan(0);
      for (const project of address.projects) {
        expect(Object.keys(project).sort()).toEqual(["description", "highlights", "id", "imageUrl", "name"]);
        expect(project.imageUrl).toBe("/assets/images/project-feature-image.png");
      }
    }
  });

  it("serves showcase data through allowlisted published projections", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const [project, settings, rooms, phaseCosts, taskCosts] = await Promise.all([
      fetch(`${baseUrl}/api/showcase/${projectId}`).then(response => response.json()),
      fetch(`${baseUrl}/api/showcase/${projectId}/visibility-settings`).then(response => response.json()),
      fetch(`${baseUrl}/api/showcase/${projectId}/floorplan-rooms`).then(response => response.json()),
      fetch(`${baseUrl}/api/showcase/${projectId}/cost-items`).then(response => response.json()),
      fetch(`${baseUrl}/api/showcase/${projectId}/task-costs`).then(response => response.json()),
    ]);
    expect(Object.keys(project).sort()).toEqual(["description", "featuredImageUrl", "id", "name"]);
    expect(settings).not.toHaveProperty("projectId");
    for (const room of rooms) {
      expect(room).not.toHaveProperty("addressId");
      expect(room).not.toHaveProperty("projectId");
    }
    for (const cost of [...phaseCosts, ...taskCosts]) {
      expect(cost).not.toHaveProperty("receiptUrls");
      expect(cost).not.toHaveProperty("vendorId");
    }
  });

  it("seeds four kitchen tasks across Demo, Rough, and Finish", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const [phases, tasks] = await Promise.all([
      fetch(`${baseUrl}/api/showcase/${projectId}/phases`).then(response => response.json()),
      fetch(`${baseUrl}/api/showcase/${projectId}/tasks`).then(response => response.json()),
    ]);
    expect(phases.map((phase: any) => phase.name)).toEqual(["Demo", "Rough", "Finish"]);
    const phaseNames = new Map(phases.map((phase: any) => [phase.id, phase.name]));
    expect(tasks.map((task: any) => [task.name, phaseNames.get(task.phaseId), task.status])).toEqual(expect.arrayContaining([
      ["Remove Cabinets, Countertops, and Appliances", "Demo", "completed"],
      ["Place Cabinets and Repair Walls", "Rough", "completed"],
      ["Install Countertops and Backsplash", "Finish", "in_progress"],
      ["Install Appliances", "Finish", "pending"],
    ]));
    expect(tasks).toHaveLength(4);
    expect(phases.map((phase: any) => phase.status)).toEqual(["completed", "completed", "in_progress"]);
    const demoTask = tasks.find((task: any) => task.name === "Remove Cabinets, Countertops, and Appliances");
    expect(demoTask.isDiy).toBeTruthy();
    expect(Number(demoTask.diySavings)).toBe(1750);
  });

  it("publishes the five curated product images as readable assets", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const items = await fetch(`${baseUrl}/api/showcase/${projectId}/featured-items`).then(response => response.json());
    expect(items.every((item: any) => item.sourceUrl === "#")).toBe(true);
    const expected = [
      ["Cordless Oscillating Multi-Tool Kit", "product-salvage-multitool.png"],
      ["Field Oak Cabinet", "product-oak-cabinet.png"],
      ["Handmade Cream Zellige Tile", "product-ivory-tile.png"],
      ["Chalk Quartz Countertop", "product-limestone-counter.png"],
      ["Harbor Reused Sink", "salvaged-harbor-sink.png"],
    ];
    for (const [name, filename] of expected) {
      const item = items.find((candidate: any) => candidate.name === name);
      expect(item?.imageUrl).toBe(`/assets/images/${filename}`);
      const image = await fetch(`${baseUrl}${item.imageUrl}`);
      expect(image.status).toBe(200);
      expect(image.headers.get("content-type")).toContain("image/png");
      expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }
  });

  it("publishes the available unique before-and-after task-photo pairs", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const photos = await fetch(`${baseUrl}/api/showcase/${projectId}/task-photos`).then(response => response.json()) as Array<{
      taskId: string;
      photoUrl: string;
      photoType: "before" | "after";
    }>;
    const photosByTask = Map.groupBy(photos, (photo) => photo.taskId);

    expect(photos).toHaveLength(8);
    expect(new Set(photos.map((photo) => photo.photoUrl)).size).toBe(photos.length);
    expect(photosByTask.size).toBe(4);
    for (const taskPhotos of photosByTask.values()) {
      expect(taskPhotos.map((photo) => photo.photoType).sort()).toEqual(["after", "before"]);
    }
  });

  it("does not expose mutable project data through unauthenticated editing APIs", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    for (const path of [
      `/api/projects/${projectId}`,
      `/api/projects/${projectId}/phases`,
      `/api/projects/${projectId}/tasks`,
      `/api/projects/${projectId}/ideas`,
      `/api/projects/${projectId}/budget-summary`,
    ]) {
      expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
    }
  });

  it("signs in with seeded demo credentials", async () => {
    cookieJar.clear();

    const signIn = await httpRequest<{ user: { email: string } }>(
      "POST",
      "/api/auth/sign-in/email",
      {
        email: "demo@example.com",
        password: "demo1234",
        rememberMe: false,
      },
    );

    expect(signIn.response.status).toBe(200);
    expect(signIn.json?.user.email).toBe("demo@example.com");
  });

  it("signs up, signs out, and signs back in with persisted cookies", async () => {
    cookieJar.clear();
    const email = `auth-test-${Date.now()}@example.com`;
    const password = "test-password-123";
    const name = "Test User";

    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);
    const token = randomUUID();

    const { storage } = await import("../../server/storage");
    await storage.createProjectInvitation({
      projectId: defaultProjectId,
      email,
      role: "viewer",
      token,
      invitedBy: defaultProjectOwnerId,
      expiresAt,
      status: "pending",
    });

    const invitationDetails = await httpRequest<{
      email: string;
      projectId: string;
      role: string;
    }>("GET", `/api/public/invitations/${token}`);

    expect(invitationDetails.response.status).toBe(200);
    expect(invitationDetails.json?.email).toBe(email);
    expect(invitationDetails.json?.projectId).toBe(defaultProjectId);

    const signUp = await httpRequest<{
      user: { email: string; id: string };
    }>("POST", `/api/public/invitations/${token}/signup`, {
      name,
      password,
      rememberMe: true,
    });

    expect(signUp.response.status).toBe(200);
    expect(signUp.json?.user.email).toBe(email);

    const currentUser = await httpRequest<{ email: string }>(
      "GET",
      "/api/auth/user",
    );
    expect(currentUser.response.status).toBe(200);
    expect(currentUser.json?.email).toBe(email);

    const signOut = await httpRequest("POST", "/api/auth/sign-out");
    expect(signOut.response.status).toBe(200);

    const afterLogout = await httpRequest("GET", "/api/auth/user");
    expect(afterLogout.response.status).toBe(401);

    const signIn = await httpRequest<{
      user: { email: string; id: string };
    }>("POST", "/api/auth/sign-in/email", {
      email,
      password,
      rememberMe: true,
    });

    expect(signIn.response.status).toBe(200);
    expect(signIn.json?.user.email).toBe(email);

    const userAfterSignIn = await httpRequest<{ email: string }>(
      "GET",
      "/api/auth/user",
    );
    expect(userAfterSignIn.response.status).toBe(200);
    expect(userAfterSignIn.json?.email).toBe(email);
  });
});
