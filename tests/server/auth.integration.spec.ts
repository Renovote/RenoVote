import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { serve } from "@hono/node-server";
import type { ServerType } from "@hono/node-server";
import type { AddressInfo } from "net";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const testDir = fileURLToPath(new URL(".", import.meta.url));
const tmpDir = path.join(testDir, ".tmp");
const dbPath = path.join(tmpDir, "auth-integration.db");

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

describe("Better Auth email flow", () => {
  it("seeds named demolition and kitchen-remodeling vendors", async () => {
    const { storage } = await import("../../server/storage");
    const vendors = await storage.getVendorsByProjectId(defaultProjectId);
    expect(vendors.some((vendor) => vendor.businessName === "Demo Vendor" || vendor.businessName === "BrightSpark Electric")).toBe(false);
    expect(vendors).toEqual(expect.arrayContaining([
      expect.objectContaining({
        businessName: "ClearSite Demolition",
        email: "hello@clearsite.example.com",
        logoUrl: "/assets/images/ClearSite_Demolition_logo.webp",
        description: expect.stringContaining("demolition"),
      }),
      expect.objectContaining({
        businessName: "Northline Kitchens",
        email: "kitchens@example.com",
        logoUrl: "/assets/images/Northline_Kitchens_logo.webp",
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
        expect(project.imageUrl).toBe("/assets/images/project-feature-image.webp");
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
    expect(Object.keys(project).sort()).toEqual(["actualBudget", "description", "estimatedBudget", "featuredImageUrl", "id", "name", "showcaseCopy", "startingImageUrl"]);
    expect(settings).not.toHaveProperty("projectId");
    for (const room of rooms) {
      expect(room).not.toHaveProperty("addressId");
      expect(room).not.toHaveProperty("projectId");
    }
    for (const cost of [...phaseCosts, ...taskCosts]) {
      expect(cost).not.toHaveProperty("receiptUrls");
    }
    for (const cost of phaseCosts) {
      expect(cost).not.toHaveProperty("vendorId");
    }
    // Task costs may carry a vendorId/vendorName, but only when that vendor opted in to public pricing;
    // otherwise both are anonymized so a hidden vendor's identity never reaches the client.
    for (const cost of taskCosts) {
      if (cost.vendorId) expect(cost.vendorName).toEqual(expect.any(String));
      else expect(cost.vendorName === null || cost.vendorName === "Vendor").toBe(true);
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

  it("publishes the curated product images as readable assets", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const items = await fetch(`${baseUrl}/api/showcase/${projectId}/featured-items`).then(response => response.json());
    expect(items.every((item: any) => item.sourceUrl === "#")).toBe(true);
    const expected = [
      ["Cordless Oscillating Multi-Tool Kit", "product-salvage-multitool.webp"],
      ["Field Oak Cabinet", "product-oak-cabinet.webp"],
      ["Handmade Cream Zellige Tile", "product-ivory-tile.webp"],
      ["Chalk Quartz Countertop", "product-limestone-counter.webp"],
      ["Harbor Reused Sink", "salvaged-harbor-sink.webp"],
      ["Hearth Stainless Appliance Package", "product-appliance-package.webp"],
    ];
    for (const [name, filename] of expected) {
      const item = items.find((candidate: any) => candidate.name === name);
      expect(item?.imageUrl).toBe(`/assets/images/${filename}`);
      const image = await fetch(`${baseUrl}${item.imageUrl}`);
      expect(image.status).toBe(200);
      expect(image.headers.get("content-type")).toContain("image/webp");
      expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }
  });

  it("publishes the appliance-selection concept image as an idea photo", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const ideas = await fetch(`${baseUrl}/api/showcase/${projectId}/ideas`).then(response => response.json());
    const idea = ideas.find((entry: any) => entry.title === "Appliance Selection");
    expect(idea?.imageUrls).toEqual(["/assets/images/idea-appliance-selection.webp"]);
    const image = await fetch(`${baseUrl}${idea.imageUrls[0]}`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toContain("image/webp");
    expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("publishes the cabinet-layout concept image as an idea photo", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const ideas = await fetch(`${baseUrl}/api/showcase/${projectId}/ideas`).then(response => response.json());
    const idea = ideas.find((entry: any) => entry.title === "Cabinet Layout and Wall Repair");
    expect(idea?.imageUrls).toEqual(["/assets/images/idea-cabinet-layout-wall-repair.webp"]);
    const image = await fetch(`${baseUrl}${idea.imageUrls[0]}`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toContain("image/webp");
    expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("publishes one unique result photo per demo task", async () => {
    const addresses = await fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    const projectId = addresses[0].projects[0].id;
    const photos = await fetch(`${baseUrl}/api/showcase/${projectId}/task-photos`).then(response => response.json()) as Array<{
      taskId: string;
      photoUrl: string;
      photoType: null;
    }>;
    const photosByTask = Map.groupBy(photos, (photo) => photo.taskId);
    const project = await fetch(`${baseUrl}/api/showcase/${projectId}`).then(response => response.json());
    const tasks = await fetch(`${baseUrl}/api/showcase/${projectId}/tasks`).then(response => response.json()) as Array<{ id: string; featuredPhotoUrl: string }>;

    expect(project.startingImageUrl).toBe("/assets/images/project-start.webp");
    expect(photos.some((photo) => photo.photoUrl === project.startingImageUrl)).toBe(false);
    expect(photos).toHaveLength(4);
    expect(new Set(photos.map((photo) => photo.photoUrl)).size).toBe(photos.length);
    expect(photosByTask.size).toBe(4);
    for (const taskPhotos of photosByTask.values()) {
      expect(taskPhotos.map((photo) => photo.photoType)).toEqual([null]);
      expect(tasks.find((task) => task.id === taskPhotos[0].taskId)?.featuredPhotoUrl).toBe(taskPhotos[0].photoUrl);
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

  it("keeps ad hoc scoring open on an idea that has already won a decision", async () => {
    // Scores are a casual signal. Winning a decision does not close them.
    const { storage } = await import("../../server/storage");
    const { decisionStorage } = await import("../../server/decision-storage");
    const idea = await storage.createIdea({ projectId: defaultProjectId, title: "Won idea", createdById: "demo-user" });
    await decisionStorage.createDecidedDecision({
      projectId: defaultProjectId, title: "Won", ideaId: idea.id, taskId: null, createdById: "demo-user",
      snapshot: await decisionStorage.buildIdeaSnapshot(idea.id, "Choice"),
    });
    expect((await storage.getIdea(idea.id))?.status).toBe("approved");
    expect((await httpRequest("PUT", `/api/ideas/${idea.id}/score`, { score: 6 })).response.status).toBe(200);
    expect((await httpRequest("DELETE", `/api/ideas/${idea.id}/score`)).response.status).toBe(200);
  });

  it("resolves the photo-compression setting against the plan default", async () => {
    // Selfhost: the plan default is off until the person chooses otherwise.
    expect((await httpRequest<any>("GET", "/api/auth/user")).json?.imageCompression).toBe(false);
    expect((await httpRequest<any>("PATCH", "/api/auth/user", { imageCompression: true })).json?.imageCompression).toBe(true);
    expect((await httpRequest<any>("GET", "/api/auth/user")).json?.imageCompression).toBe(true);
    expect((await httpRequest("PATCH", "/api/auth/user", { imageCompression: "yes" })).response.status).toBe(400);
    // null clears the choice, so the plan default applies again.
    expect((await httpRequest<any>("PATCH", "/api/auth/user", { imageCompression: null })).json?.imageCompression).toBe(false);
  });

  it("persists private showcase copy and independent budget overrides through publication", async () => {
    const { storage } = await import("../../server/storage");
    const original = await storage.getProject(defaultProjectId);
    const notes = [{ id: "welcome", anchor: "section:hero", text: "Made with love", isPublic: true, style: "rose", attachment: "pin", font: "serif", size: "medium", x: 30, y: 20 }];
    const privateNote = { ...notes[0], id: "private-note", text: "Not ready to share", isPublic: false };
    const saved = await httpRequest<any>("PATCH", `/api/projects/${defaultProjectId}`, {
      isPublic: false, estimatedBudget: "0", actualBudget: "123.45",
      description: "Updated project description", showcaseCopy: { ideasTitle: "Our ideas", ideasDescription: "", notes: [...notes, privateNote] },
    });
    expect(saved.response.status).toBe(200);
    expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { notes: [{ ...notes[0], x: 200 }] } })).response.status).toBe(400);
    const unauthorized = await fetch(`${baseUrl}/api/projects/${defaultProjectId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showcaseCopy: { notes: [] } }) });
    expect(unauthorized.status).toBe(401);
    const privatePreview = await httpRequest<any>("GET", `/api/projects/${defaultProjectId}`);
    expect(Number(privatePreview.json.estimatedBudget)).toBe(0);
    expect(Number(privatePreview.json.actualBudget)).toBe(123.45);
    expect(privatePreview.json.showcaseCopy).toEqual({ ideasTitle: "Our ideas", ideasDescription: "", notes: [...notes, privateNote] });
    expect((await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`)).status).toBe(404);
    const cleared = await httpRequest<any>("PATCH", `/api/projects/${defaultProjectId}`, { estimatedBudget: null, actualBudget: null });
    expect(cleared.json.estimatedBudget).toBeNull();
    expect(cleared.json.actualBudget).toBeNull();
    expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { actualBudget: "-10" })).response.status).toBe(400);
    await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { isPublic: true });
    expect((await httpRequest<any>("GET", `/api/projects/${defaultProjectId}/changes-summary`)).json.totalChanges).toBeGreaterThan(0);
    expect((await httpRequest("POST", `/api/projects/${defaultProjectId}/publish`, {})).response.status).toBe(200);
    const published = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
    expect(published.showcaseCopy).toEqual({ ideasTitle: "Our ideas", ideasDescription: "", notes });
    expect((await httpRequest<any>("GET", `/api/projects/${defaultProjectId}/changes-summary`)).json.totalChanges).toBe(0);
    await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { notes: [...notes, { ...privateNote, isPublic: true }] } });
    const stillPrivate = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
    expect(stillPrivate.showcaseCopy.notes).toEqual(notes);
    expect((await httpRequest("POST", `/api/projects/${defaultProjectId}/publish`, {})).response.status).toBe(200);
    const newlyPublic = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
    expect(newlyPublic.showcaseCopy.notes.map((entry: { id: string }) => entry.id)).toEqual(["welcome", "private-note"]);
    await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { notes: [...notes, privateNote] } });
    expect((await httpRequest("POST", `/api/projects/${defaultProjectId}/publish`, {})).response.status).toBe(200);
    const hiddenAgain = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
    expect(hiddenAgain.showcaseCopy.notes).toEqual(notes);
    await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { notes: [{ ...notes[0], text: "Unpublished edit" }] } });
    const unchanged = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
    expect(unchanged.showcaseCopy.notes[0].text).toBe("Made with love");
    await storage.updateProject(defaultProjectId, { description: original!.description, isPublic: original!.isPublic, showcaseCopy: null });
  });

  it("uploads videos with accounting, ownership validation, draft isolation and cleanup", async () => {
    const { storage } = await import("../../server/storage");
    const { getEntitlementUsage } = await import("../../server/entitlements");
    const original = await storage.getProject(defaultProjectId);
    const before = await getEntitlementUsage();
    const bytes = Buffer.from([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);
    const form = new FormData(); form.append("video", new Blob([bytes], { type: "video/mp4" }), "test.mp4");
    const upload = await fetch(`${baseUrl}/api/projects/${defaultProjectId}/videos`, { method: "POST", headers: { Cookie: serializeCookies()! }, body: form });
    expect(upload.status).toBe(200);
    const { url } = await upload.json();
    expect((await getEntitlementUsage()).storageBytes.current).toBe(before.storageBytes.current + bytes.length);
    const ranged = await fetch(`${baseUrl}${url}`, { headers: { Range: "bytes=4-7" } });
    expect(ranged.status).toBe(206); expect(await ranged.text()).toBe("ftyp");
    const video = { url, autoplay: false, muted: true, loop: false, controls: true };
    const forged = { ...video, url: "/assets/showcase-videos/nonexistent.mp4" };
    expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { videos: { "section:hero": forged } } })).response.status).toBe(400);
    const liveBefore = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(r => r.json());
    await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { autoPublish: false, showcaseCopy: { videos: { "section:hero": video } } });
    const liveAfter = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(r => r.json());
    expect(liveAfter.showcaseCopy?.videos).toEqual(liveBefore.showcaseCopy?.videos);
    await httpRequest("POST", `/api/projects/${defaultProjectId}/videos/cleanup`, { urls: [url] });
    expect((await fetch(`${baseUrl}${url}`)).status).toBe(200);
    await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { videos: { "section:hero": null } } });
    expect((await httpRequest("POST", `/api/projects/${defaultProjectId}/videos/cleanup`, { urls: [url] })).response.status).toBe(200);
    expect((await fetch(`${baseUrl}${url}`)).status).toBe(404);
    expect((await getEntitlementUsage()).storageBytes.current).toBe(before.storageBytes.current);
    await storage.updateProject(defaultProjectId, { showcaseCopy: original!.showcaseCopy, autoPublish: original!.autoPublish });
  });

  it("accepts image links on Free and gates videos across existing media endpoints", async () => {
    const { runtimeConfig } = await import("../../server/config/runtime");
    const { storage } = await import("../../server/storage");
    const mode = { deploymentMode: runtimeConfig.deploymentMode, planTier: runtimeConfig.planTier };
    const task = (await storage.getTasksByProjectId(defaultProjectId))[0];
    const idea = (await storage.getIdeasByProjectId(defaultProjectId))[0];
    const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const sendPhoto = async (video: boolean) => {
      const body = new FormData();
      if (video) body.append("photo", new Blob([Buffer.from([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109])], { type: "video/mp4" }), "clip.mp4");
      else body.append("photoUrl", url);
      return fetch(`${baseUrl}/api/tasks/${task.id}/photos`, { method: "POST", headers: { Cookie: serializeCookies()! }, body });
    };
    try {
      Object.assign(runtimeConfig, { deploymentMode: "commercial", planTier: "free" });
      expect((await httpRequest("PATCH", `/api/tasks/${task.id}`, { featuredPhotoUrl: "https://images.example.com/photo.jpg" })).response.status).toBe(200);
      expect((await httpRequest("PATCH", `/api/tasks/${task.id}`, { featuredPhotoUrl: url })).response.status).toBe(403);
      expect((await httpRequest("PATCH", `/api/ideas/${idea.id}`, { imageUrls: [url] })).response.status).toBe(403);
      expect((await sendPhoto(false)).status).toBe(403);
      expect((await sendPhoto(true)).status).toBe(403);
      Object.assign(runtimeConfig, { planTier: "plus" });
      expect((await httpRequest("PATCH", `/api/tasks/${task.id}`, { featuredPhotoUrl: url })).response.status).toBe(200);
      expect((await httpRequest("PATCH", `/api/ideas/${idea.id}`, { imageUrls: [url, "https://images.example.com/photo.png"] })).response.status).toBe(200);
      expect((await storage.getIdea(idea.id))?.imageUrls).toEqual([url, "https://images.example.com/photo.png"]);
      const uploaded = await sendPhoto(true);
      expect(uploaded.status).toBe(200);
      const photo = await uploaded.json();
      expect(photo.photoUrl).toMatch(/^\/assets\/showcase-videos\//);
      expect((await httpRequest("DELETE", `/api/task-photos/${photo.id}`)).response.status).toBe(200);
      expect((await fetch(`${baseUrl}${photo.photoUrl}`)).status).toBe(404);
    } finally {
      Object.assign(runtimeConfig, mode);
      await storage.updateTask(task.id, { featuredPhotoUrl: task.featuredPhotoUrl });
      await storage.updateIdea(idea.id, { imageUrls: idea.imageUrls });
    }
  });

  it("gates paid showcase writes and public rendering while keeping stories available", async () => {
    const { runtimeConfig } = await import("../../server/config/runtime");
    const { storage } = await import("../../server/storage");
    const modes = { deploymentMode: runtimeConfig.deploymentMode, planTier: runtimeConfig.planTier };
    const original = await storage.getProject(defaultProjectId);
    const notes = [{ id: "paid-note", anchor: "section:hero", text: "A memory", isPublic: true, style: "butter", attachment: "pin", font: "serif", size: "medium", x: 20, y: 20 }];
    const theme = { palette: "ocean", font: "modern" };
    try {
      Object.assign(runtimeConfig, { deploymentMode: "commercial", planTier: "free" });
      expect((await httpRequest<any>("GET", "/api/entitlements/features")).json).toEqual({ showcaseNotes: false, showcasePersonalization: false, showcaseVideo: false, affiliateControl: "renovote", mcpAccess: false });
      const video = { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", autoplay: false, muted: true, loop: false, controls: true };
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { videos: { "section:hero": video } } })).response.status).toBe(403);
      expect((await httpRequest("POST", `/api/projects/${defaultProjectId}/videos`, {})).response.status).toBe(403);
      expect((await httpRequest("POST", "/api/projects", { addressId: original!.addressId, name: "Video bypass", showcaseCopy: { videos: { "section:hero": video } } })).response.status).toBe(403);
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { notes } })).response.status).toBe(403);
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { theme } })).response.status).toBe(403);
      expect((await httpRequest("POST", "/api/projects", { addressId: original!.addressId, name: "Bypass attempt", showcaseCopy: { theme } })).response.status).toBe(403);
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { stories: { "section:hero": "Our reason.\n\nOur inspiration." } } })).response.status).toBe(200);
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { stories: { "section:hero": "One\n\nTwo\n\nThree" } } })).response.status).toBe(400);
      Object.assign(runtimeConfig, { planTier: "plus" });
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { videos: { "section:hero": video } } })).response.status).toBe(200);
      expect((await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { notes, theme } })).response.status).toBe(200);
      const saves = await Promise.all([
        httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { stories: { "section:ideas": "Ideas story" } } }),
        httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { stories: { "section:costs": "Budget story" } } }),
      ]);
      expect(saves.every(result => result.response.status === 200)).toBe(true);
      const saved = await storage.getProject(defaultProjectId);
      expect(saved?.showcaseCopy).toMatchObject({ notes, theme, stories: { "section:ideas": "Ideas story", "section:costs": "Budget story", "section:hero": "Our reason.\n\nOur inspiration." } });
      await storage.updateProject(defaultProjectId, { isPublic: true, autoPublish: true });
      await httpRequest("PATCH", `/api/projects/${defaultProjectId}`, { showcaseCopy: { stories: { "section:hero": "Auto-published story" } } });
      const published = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
      expect(published.showcaseCopy).toMatchObject({ notes, theme, stories: { "section:hero": "Auto-published story" } });
      Object.assign(runtimeConfig, { planTier: "free" });
      const downgraded = await fetch(`${baseUrl}/api/showcase/${defaultProjectId}`).then(response => response.json());
      expect(downgraded.showcaseCopy.theme).toBeUndefined();
      expect(downgraded.showcaseCopy.notes).toBeUndefined();
      expect(downgraded.showcaseCopy.videos).toBeUndefined();
      expect(downgraded.showcaseCopy.stories["section:hero"]).toBe("Auto-published story");
      expect((await storage.getProject(defaultProjectId))?.showcaseCopy?.notes).toEqual(notes);
      Object.assign(runtimeConfig, { deploymentMode: "selfhost" });
      expect((await httpRequest<any>("GET", "/api/entitlements/features")).json).toEqual({ showcaseNotes: true, showcasePersonalization: true, showcaseVideo: true, affiliateControl: "creator", mcpAccess: true });
    } finally {
      Object.assign(runtimeConfig, modes);
      await storage.updateProject(defaultProjectId, { showcaseCopy: original!.showcaseCopy, autoPublish: original!.autoPublish, isPublic: original!.isPublic });
    }
  });

  it("shares the address with a public project but only goes live on publish, unless autoPublish is on", async () => {
    const { storage } = await import("../../server/storage");
    const address = await storage.createAddress({ userId: "demo-user", name: "Share address", street: "1 Share Street", city: "Test", country: "US" });
    expect(Boolean(address.isPublic)).toBe(false);
    const created = await httpRequest<any>("POST", "/api/projects", { addressId: address.id, name: "Share project", isPublic: true });
    expect(created.response.status).toBe(200);
    expect(Boolean(created.json.autoPublish)).toBe(false);
    expect(Boolean((await storage.getAddress(address.id))?.isPublic)).toBe(true);
    const listed = () => fetch(`${baseUrl}/api/public-addresses`).then(response => response.json());
    expect((await listed()).some((a: any) => a.id === address.id)).toBe(false);

    expect((await httpRequest("POST", `/api/projects/${created.json.id}/publish`, {})).response.status).toBe(200);
    expect((await listed()).some((a: any) => a.id === address.id)).toBe(true);

    const second = await httpRequest<any>("POST", "/api/projects", { addressId: address.id, name: "Auto project", isPublic: false, autoPublish: true });
    expect((await httpRequest("PATCH", `/api/projects/${second.json.id}`, { isPublic: true })).response.status).toBe(200);
    expect(Boolean((await storage.getLatestPublishedVersion(second.json.id))?.isLatestPublished)).toBe(true);
  });

  it("sends baseline security headers", async () => {
    const response = await fetch(`${baseUrl}/api/public-addresses`);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("denies private project data and budget edits to nonmembers", async () => {
    const { storage } = await import("../../server/storage");
    const address = await storage.createAddress({ userId: "demo-collaborator", name: "Private address", street: "1 Private Street", city: "Test", country: "US" });
    const project = await storage.createProject({ ownerId: "demo-collaborator", addressId: address.id, name: "Private project", isPublic: false });
    for (const suffix of ["", "/budget-summary", "/ideas", "/tasks", "/floorplan-background"]) {
      expect((await httpRequest("GET", `/api/projects/${project.id}${suffix}`)).response.status).toBe(403);
    }
    expect((await httpRequest("PATCH", `/api/projects/${project.id}`, { actualBudget: "100" })).response.status).toBe(403);
    const idea = await storage.createIdea({ projectId: project.id, title: "Private idea", createdById: "demo-collaborator" });
    const item = await storage.createFeaturedItem({ ideaId: idea.id, name: "Private item" });
    expect((await httpRequest("POST", `/api/ideas/${idea.id}/featured-items`, { name: "Unauthorized item" })).response.status).toBe(403);
    expect((await httpRequest("DELETE", `/api/featured-items/${item.id}`)).response.status).toBe(403);
    expect(await storage.getFeaturedItem(item.id)).toBeDefined();
  });

  it("manages multiple items on an idea independently", async () => {
    const { storage } = await import("../../server/storage");
    const [idea] = await storage.getIdeasByProjectId(defaultProjectId);
    const first = await httpRequest<any>("POST", `/api/ideas/${idea.id}/featured-items`, { name: "Cabinets", observedPrice: "0", isPublic: true });
    const second = await httpRequest<any>("POST", `/api/ideas/${idea.id}/featured-items`, { name: "Repair kit", isPublic: false });
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);
    expect(first.json.taskId).toBeNull();
    const updated = await httpRequest<any>("PATCH", `/api/featured-items/${first.json.id}`, { name: "Oak cabinets", purchasedPrice: "25.00", isPublic: false });
    expect(updated.response.status).toBe(200);
    expect(updated.json.name).toBe("Oak cabinets");
    expect((await storage.getFeaturedItem(second.json.id))?.name).toBe("Repair kit");
    expect((await httpRequest("POST", `/api/ideas/${idea.id}/featured-items`, { name: "Invalid price", observedPrice: "-1" })).response.status).toBe(400);
    expect((await httpRequest("DELETE", `/api/featured-items/${second.json.id}`)).response.status).toBe(200);
    expect(await storage.getFeaturedItem(second.json.id)).toBeUndefined();
    expect(await storage.getFeaturedItem(first.json.id)).toBeDefined();
    await storage.deleteFeaturedItem(first.json.id);
  });

  it("saves and clears the text displayed for ideas, tasks and phases", async () => {
    const { storage } = await import("../../server/storage");
    const [idea] = await storage.getIdeasByProjectId(defaultProjectId);
    const [task] = await storage.getTasksByProjectId(defaultProjectId);
    const [phase] = await storage.getPhasesByProjectId(defaultProjectId);
    for (const [resource, entity] of [["ideas", idea], ["tasks", task], ["phases", phase]] as const) {
      expect((await httpRequest("PATCH", `/api/${resource}/${entity.id}`, { description: "New display text" })).response.status).toBe(200);
      const records = await httpRequest<any[]>("GET", `/api/projects/${defaultProjectId}/${resource}`);
      expect(records.json?.find(record => record.id === entity.id)?.description).toBe("New display text");
      expect((await httpRequest("PATCH", `/api/${resource}/${entity.id}`, { description: "" })).response.status).toBe(200);
      const cleared = await httpRequest<any[]>("GET", `/api/projects/${defaultProjectId}/${resource}`);
      expect(cleared.json?.find(record => record.id === entity.id)?.description).toBe("");
    }
  });

  it("records and updates Budget ledger costs and item prices", async () => {
    const { storage } = await import("../../server/storage");
    const [task] = await storage.getTasksByProjectId(defaultProjectId);
    const created = await httpRequest<any>("POST", `/api/tasks/${task.id}/costs`, { description: "Budget expense", amount: "45.25" });
    expect(created.response.status).toBe(200);
    const updated = await httpRequest<any>("PATCH", `/api/task-costs/${created.json.id}`, { description: "Confirmed expense", amount: "42.00" });
    expect(updated.response.status).toBe(200);
    expect(Number(updated.json.amount)).toBe(42);
    const ledger = await httpRequest<any>("GET", `/api/projects/${defaultProjectId}/budget-summary`);
    expect(ledger.json.phases.flatMap((phase: any) => phase.ledger).find((entry: any) => entry.id === created.json.id).amount).toBe(42);
    const [item] = await storage.getFeaturedItemsByProjectId(defaultProjectId);
    const priced = await httpRequest<any>("PATCH", `/api/featured-items/${item.id}`, { observedPrice: "99.00", purchasedPrice: "89.00" });
    expect(priced.response.status).toBe(200);
    expect(Number(priced.json.purchasedPrice)).toBe(89);
    expect((await httpRequest("PATCH", `/api/featured-items/${item.id}`, { purchasedPrice: "-1" })).response.status).toBe(400);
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

    const signOut = await httpRequest("POST", "/api/auth/sign-out", {});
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
