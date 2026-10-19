import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The same crawler-facing pages on an ordinary (non-demo) workspace: they work,
// say nothing that is only true of the demo, and keep signed-in pages out of search.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-seo-selfhost-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "selfhost";
process.env.SEED_PROFILE = "default";
process.env.NODE_ENV = "test";
process.env.BASE_URL = "http://localhost:5003";
process.env.BETTER_AUTH_URL = "http://localhost:5003";

const ORIGIN = "http://localhost:5003";
let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
let seo: typeof import("../../server/http/routes/seo");
let indexHtml: string;

beforeAll(async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  await bootstrapDatabase({ skipSeed: true });
  const { createApp } = await import("../../server/http/app");
  app = createApp();
  seo = await import("../../server/http/routes/seo");
  indexHtml = await readFile(path.resolve(import.meta.dirname, "../../client/index.html"), "utf-8");
});
afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

async function page(pathname: string) {
  const { Hono } = await import("hono");
  const probe = new Hono();
  probe.get("*", async (c) => c.html(await seo.decorateIndexHtml(c, indexHtml)));
  return (await probe.request(`${ORIGIN}${pathname}`)).text();
}

describe("crawler pages outside the demo", () => {
  it("serves the tour, llms.txt, robots.txt and sitemap.xml", async () => {
    for (const route of ["/tour", "/llms.txt", "/robots.txt", "/sitemap.xml"]) {
      expect((await app.request(`${ORIGIN}${route}`)).status, route).toBe(200);
    }
    const robots = await (await app.request(`${ORIGIN}/robots.txt`)).text();
    expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    const sitemap = await (await app.request(`${ORIGIN}/sitemap.xml`)).text();
    expect(sitemap).toContain(`<loc>${ORIGIN}/tour</loc>`);
  });

  it("claims nothing that is only true of the demo", async () => {
    const tour = await (await app.request(`${ORIGIN}/tour`)).text();
    const llms = await (await app.request(`${ORIGIN}/llms.txt`)).text();
    for (const text of [tour, llms, await page("/")]) {
      expect(text).not.toMatch(/sample data|private copy|public demo|RenoVote demo/i);
    }
    expect(tour).not.toContain(`href="${ORIGIN}/ideas"`);
  });

  it("tags the home page, and keeps signed-in pages out of search", async () => {
    const home = await page("/");
    expect(home).toContain(`<link rel="canonical" href="${ORIGIN}/" />`);
    expect(home).not.toContain('content="noindex"');
    const ideas = await page("/ideas");
    expect(ideas).toContain('<meta name="robots" content="noindex" />');
  });

  it("leaves paths it has nothing to say about as built", async () => {
    expect(await page("/login")).toBe(indexHtml);
    expect(await page("/showcase/no-such-project")).toBe(indexHtml);
  });
});
