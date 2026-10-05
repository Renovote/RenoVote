// Renders every client screen to a PNG under dist/screens/.
//
//   bun run screenshots
//
// Uses the same fixture-backed test mode as tests/browser (?testMode=1 plus a
// fetch mock over client/src/lib/testFixtures.ts), so it needs no database,
// login, or API server - only the Vite dev server, which this script starts.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

const PORT = 5181;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.resolve("dist/screens");

const SCREENS: Array<{ name: string; path: string }> = [
  { name: "home", path: "/" },
  { name: "login", path: "/login" },
  { name: "accept-invitation", path: "/accept-invitation" },
  { name: "public-directory", path: "/public" },
  { name: "showcase", path: "/showcase/proj-heritage-kitchen" },
  { name: "public-preview", path: "/public-preview" },
  { name: "projects", path: "/projects" },
  { name: "tasks", path: "/tasks" },
  { name: "ideas", path: "/ideas" },
  { name: "vendors", path: "/vendors" },
  { name: "budget", path: "/budget" },
  { name: "floorplan", path: "/floorplan" },
  { name: "user-management", path: "/user-management" },
  { name: "email-templates", path: "/email-templates" },
  { name: "profile", path: "/profile" },
  { name: "not-found", path: "/does-not-exist" },
];

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

async function waitForServer(): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(BASE_URL)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Vite dev server did not start on ${BASE_URL}`);
}

const server = spawn("bunx", ["vite", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
  stdio: "ignore",
});

try {
  await waitForServer();
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const failures: string[] = [];

  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.name === "mobile",
      deviceScaleFactor: 2,
    });
    // Same in-browser API mock the Playwright specs use.
    await context.addInitScript(() => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = new URL(
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
          location.origin,
        );
        if (url.pathname.startsWith("/api/")) {
          const modulePath = "/src/lib/testFixtures.ts";
          const { handleTestRequest } = await import(/* @vite-ignore */ modulePath);
          const response = handleTestRequest({
            method: init?.method ?? "GET",
            url,
            payload: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
          });
          if (response) return response;
          if (url.pathname.endsWith("/floorplan-background")) return Response.json({ effectiveFloorplanUrl: null });
          if (url.pathname.endsWith("/featured-items") || url.pathname.endsWith("/cost-items")) return Response.json([]);
        }
        return originalFetch(input, init);
      };
    });

    for (const screen of SCREENS) {
      const page = await context.newPage();
      try {
        await page.goto(`${BASE_URL}${screen.path}?testMode=1`, { waitUntil: "networkidle" });
        // Let route transitions and entrance animations settle.
        await page.waitForTimeout(600);
        const file = path.join(OUT_DIR, `${screen.name}-${viewport.name}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`✓ ${path.relative(process.cwd(), file)}`);
      } catch (error) {
        failures.push(`${screen.name}-${viewport.name}: ${(error as Error).message}`);
        console.error(`✗ ${screen.name}-${viewport.name}`);
      } finally {
        await page.close();
      }
    }
    await context.close();
  }

  await browser.close();
  if (failures.length) {
    console.error(`\n${failures.length} screenshot(s) failed:\n${failures.join("\n")}`);
    process.exitCode = 1;
  }
} finally {
  server.kill();
}
