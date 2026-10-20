import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

// What the public demo tells crawlers and agents (tour, llms.txt, robots.txt,
// sitemap.xml, page tags) and how it treats bots. Same temp database pattern
// as demo-sandbox.spec.ts.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-seo-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.SEED_PROFILE = "demo";
process.env.NODE_ENV = "test";
process.env.AUTH_JWT_SECRET = "demo-test-secret-not-real";
process.env.BASE_URL = "https://demo.example.test";
process.env.BETTER_AUTH_URL = "https://demo.example.test";

const ORIGIN = "https://demo.example.test";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15";
const GPTBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)";

let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
let sandbox: typeof import("../../server/services/demo-sandbox");
let seo: typeof import("../../server/http/routes/seo");
let dbm: typeof import("../../server/db");
let indexHtml: string;
let showcases: { id: string; name: string; description: string | null; featuredImageUrl: string | null }[];

beforeAll(async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  await bootstrapDatabase();
  const { createApp } = await import("../../server/http/app");
  app = createApp();
  sandbox = await import("../../server/services/demo-sandbox");
  seo = await import("../../server/http/routes/seo");
  dbm = await import("../../server/db");
  indexHtml = await readFile(path.resolve(import.meta.dirname, "../../client/index.html"), "utf-8");
  showcases = await (await get("/api/public-projects")).json();
});
afterAll(async () => {
  dbm?.connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

function startCopy(userAgent: string) {
  return Promise.resolve(app.request(`${ORIGIN}/api/demo/start`, { method: "POST", headers: { "user-agent": userAgent } }));
}

function get(url: string, userAgent = BROWSER) {
  return Promise.resolve(app.request(`${ORIGIN}${url}`, { headers: { "user-agent": userAgent } }));
}

/** The index.html the server would send for this path. */
async function page(pathname: string) {
  const { Hono } = await import("hono");
  const probe = new Hono();
  probe.get("*", async (c) => c.html(await seo.decorateIndexHtml(c, indexHtml)));
  return (await probe.request(`${ORIGIN}${pathname}`)).text();
}

const jsonLdOf = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
const metaOf = (html: string, attribute: "name" | "property", key: string) => html.match(new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`))?.[1];
const decode = (value: string | undefined) => value?.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

describe("the demo tour", () => {
  it("is plain HTML that names both sample renovations and links to their showcases", async () => {
    const response = await get("/tour");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();

    expect(showcases.map((project) => project.name).sort()).toEqual(["Cedar Lane Primary Bathroom", "Maple Street Kitchen Remodel"]);
    for (const project of showcases) {
      expect(html).toContain(project.name);
      expect(html).toContain(`href="${ORIGIN}/showcase/${project.id}"`);
    }
    expect(html).not.toContain("<script src");
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("https://renovote.com");
    expect(html).toMatch(/demo with sample data|a demo/i);
  });

  it("links to every app page and describes each feature", async () => {
    const html = await (await get("/tour")).text();
    for (const feature of ["/ideas", "/decisions", "/budget", "/projects", "/tasks", "/purchases", "/vendors", "/floorplan", "/public-preview"]) {
      expect(html).toContain(`href="${ORIGIN}${feature}"`);
    }
    expect(html).toContain("from 1 to 10");
  });

  it("follows the database: a renamed project is renamed in the tour", async () => {
    const { publishedVersions } = await import("../../server/database/schema");
    const target = showcases.find((project) => project.name === "Cedar Lane Primary Bathroom")!;
    const [published] = await dbm.db.select().from(publishedVersions).where(eq(publishedVersions.projectId, target.id));
    await dbm.db.update(publishedVersions).set({ projectSnapshot: { ...(published.projectSnapshot as object), name: "Renamed for the test" } as never }).where(eq(publishedVersions.id, published.id));
    try {
      const html = await (await get("/tour")).text();
      expect(html).toContain("Renamed for the test");
      expect(html).not.toContain("Cedar Lane Primary Bathroom");
    } finally {
      await dbm.db.update(publishedVersions).set({ projectSnapshot: published.projectSnapshot as never }).where(eq(publishedVersions.id, published.id));
    }
  });
});

describe("llms.txt, robots.txt and sitemap.xml", () => {
  it("serves an llms.txt that indexes the tour and both showcases", async () => {
    const response = await get("/llms.txt");
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text.startsWith("# ")).toBe(true);
    expect(text).toContain(`${ORIGIN}/tour`);
    for (const project of showcases) expect(text).toContain(`[${project.name}](${ORIGIN}/showcase/${project.id})`);
  });

  it("serves a robots.txt that welcomes AI crawlers and points to the sitemap", async () => {
    const text = await (await get("/robots.txt")).text();
    for (const agent of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "OAI-SearchBot"]) {
      expect(text).toMatch(new RegExp(`User-agent: ${agent}\\nAllow: /\\n`));
    }
    expect(text).toContain("Disallow: /api/");
    expect(text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  it("serves a sitemap of the home page, the tour and each showcase", async () => {
    const response = await get("/sitemap.xml");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("xml");
    const xml = await response.text();
    expect([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort()).toEqual(
      [`${ORIGIN}/`, `${ORIGIN}/tour`, ...showcases.map((project) => `${ORIGIN}/showcase/${project.id}`)].sort(),
    );
  });
});

describe("tags in the served page", () => {
  it("gives a showcase page tags and structured data that match what the page shows", async () => {
    for (const listed of showcases) {
      const shown = await (await get(`/api/showcase/${listed.id}`)).json();
      const html = await page(`/showcase/${listed.id}`);
      const url = `${ORIGIN}/showcase/${listed.id}`;

      expect(decode(html.match(/<title>([^<]*)<\/title>/)?.[1])).toBe(`${shown.name} | RenoVote demo`);
      expect(decode(metaOf(html, "name", "description"))).toBe(shown.description);
      expect(html).toContain(`<link rel="canonical" href="${url}" />`);
      expect(decode(metaOf(html, "property", "og:title"))).toBe(`${shown.name} | RenoVote demo`);
      expect(decode(metaOf(html, "property", "og:description"))).toBe(shown.description);
      expect(metaOf(html, "property", "og:url")).toBe(url);
      expect(metaOf(html, "name", "twitter:card")).toBeDefined();
      if (shown.featuredImageUrl) expect(metaOf(html, "property", "og:image")).toBe(`${ORIGIN}${shown.featuredImageUrl}`);

      expect(html).toContain('Powered by <a href="https://renovote.com" rel="noopener">RenoVote</a>');
      const [ld] = jsonLdOf(html);
      expect(ld).toMatchObject({ "@type": "WebPage", name: shown.name, description: shown.description, url });
      expect(html).toContain('<div id="root"></div>');
      expect(html).not.toContain('content="noindex"');
    }
  });

  it("writes the Powered by RenoVote link into the page unless it is off", () => {
    const showcase = { id: "p1", name: "Kitchen", description: "A kitchen.", imageUrl: null, isVisitorCopy: false, showCredit: true };
    expect(seo.showcaseHead(ORIGIN, showcase).noscriptHtml).toContain('<a href="https://renovote.com" rel="noopener">RenoVote</a>');
    expect(seo.showcaseHead(ORIGIN, { ...showcase, showCredit: false }).noscriptHtml).not.toContain("renovote.com");
  });

  it("decides the credit from the plan and the owner's setting", async () => {
    const { showRenovoteCredit } = await import("../../server/services/public-projection");
    expect(showRenovoteCredit({}, false)).toBe(true); // on by default
    expect(showRenovoteCredit({ showRenovoteCredit: false }, false)).toBe(false); // paid or self-hosted may turn it off
    expect(showRenovoteCredit({ showRenovoteCredit: false }, true)).toBe(true); // the free plan may not
  });

  it("follows the owner's setting in the served page", async () => {
    const { publishedVersions } = await import("../../server/database/schema");
    const target = showcases[0];
    const [published] = await dbm.db.select().from(publishedVersions).where(eq(publishedVersions.projectId, target.id));
    const settings = published.visibilitySettings as Record<string, unknown>;
    expect(await page(`/showcase/${target.id}`)).toContain("Powered by");
    await dbm.db.update(publishedVersions).set({ visibilitySettings: { ...settings, showRenovoteCredit: false } as never }).where(eq(publishedVersions.id, published.id));
    try {
      expect(await page(`/showcase/${target.id}`)).not.toContain("Powered by");
    } finally {
      await dbm.db.update(publishedVersions).set({ visibilitySettings: settings as never }).where(eq(publishedVersions.id, published.id));
    }
  });

  it("escapes what it is given", async () => {
    const { escapeHtml, injectHead } = await import("../../server/http/lib/seo-html");
    expect(escapeHtml(`"><script>`)).toBe("&quot;&gt;&lt;script&gt;");
    const out = injectHead(indexHtml, { title: "x", description: "y", canonical: `${ORIGIN}/`, siteName: "s", jsonLd: [{ name: "</script><b>" }] });
    expect(out).not.toContain("</script><b>");
    expect(jsonLdOf(out)[0].name).toBe("</script><b>");
  });

  it("leaves an unknown showcase and unknown paths as they were built", async () => {
    expect(await page("/showcase/no-such-project")).toBe(indexHtml);
    expect(await page("/login")).toBe(indexHtml);
  });

  it("describes the home page and the app pages, with text for readers that run no script", async () => {
    const home = await page("/");
    expect(home).toContain(`<link rel="canonical" href="${ORIGIN}/" />`);
    expect(decode(metaOf(home, "name", "description"))).toContain("RenoVote");
    expect(jsonLdOf(home)[0]).toMatchObject({ "@type": "WebSite", url: `${ORIGIN}/` });
    expect(home).toMatch(/<noscript>[\s\S]*<h1>[\s\S]*<\/noscript>/);
    for (const project of showcases) expect(home).toContain(`${ORIGIN}/showcase/${project.id}`);

    for (const route of ["/ideas", "/decisions", "/budget", "/projects", "/tasks", "/purchases", "/vendors", "/floorplan", "/public-preview"]) {
      const html = await page(route);
      expect(html, route).toContain(`<link rel="canonical" href="${ORIGIN}${route}" />`);
      expect(metaOf(html, "name", "description"), route).toBeTruthy();
      expect(html, route).toContain("<noscript>");
    }
  });

  it("marks a visitor's own public copy noindex and keeps it out of the sitemap and tour", async () => {
    const room = { maxActive: 10_000, maxPerMinute: 10_000, lifetimeMs: 60_000 };
    const created = await sandbox.createSandbox(Date.now(), room);
    if (!created.ok) throw new Error("no copy");
    try {
      const { projects, publishedVersions } = await import("../../server/database/schema");
      const [copy] = await dbm.db.select().from(projects).where(eq(projects.ownerId, created.userId)).limit(1);
      await dbm.db.update(projects).set({ isPublic: true }).where(eq(projects.id, copy.id));
      await dbm.db.insert(publishedVersions).values({ projectId: copy.id, isLatestPublished: true, phases: [], tasks: [], ideas: [], visibilitySettings: {}, phaseOverrides: [], taskOverrides: [], ideaOverrides: [], projectSnapshot: { ...copy, isPublic: true }, publishedBy: created.userId } as never);

      expect(await page(`/showcase/${copy.id}`)).toContain('<meta name="robots" content="noindex" />');
      expect(await (await get("/sitemap.xml")).text()).not.toContain(copy.id);
      expect(await (await get("/tour")).text()).not.toContain(copy.id);
    } finally {
      // Later tests count copies against the real limits.
      await sandbox.deleteSandbox(created.userId);
    }
  });
});

describe("bots and the visitor copies", () => {
  it("gives a crawler the shared read-only view and no copy", async () => {
    const before = await sandbox.countSandboxes(Date.now());
    // Neither reading the status nor asking for a copy gives a crawler one.
    const response = await get("/api/session/status", GPTBOT);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.user.id).toBe("demo-user");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect((await startCopy(GPTBOT)).headers.get("set-cookie")).toBeNull();
    expect((await sandbox.countSandboxes(Date.now())).active).toBe(before.active);
  });

  it("still gives a normal browser its own copy", async () => {
    const before = await sandbox.countSandboxes(Date.now());
    // Reading the status changes nothing; asking for a copy makes one.
    expect((await get("/api/session/status", BROWSER)).headers.get("set-cookie")).toBeNull();
    expect((await sandbox.countSandboxes(Date.now())).active).toBe(before.active);
    const response = await startCopy(BROWSER);
    expect(response.headers.get("set-cookie")).toContain("rv_demo=");
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    const status = await Promise.resolve(app.request(`${ORIGIN}/api/session/status`, { headers: { "user-agent": BROWSER, cookie } }));
    const body = await status.json();
    expect(body.user.id.startsWith("dv-")).toBe(true);
    expect((await sandbox.countSandboxes(Date.now())).active).toBe(before.active + 1);
    // Leave no copy behind: later tests count copies against the real limits.
    await sandbox.deleteSandbox(body.user.id);
  });
});
