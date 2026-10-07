// Captures the screenshots used by the product docs (docs-site/assets) from the
// real app, running with the seeded demo project on throwaway data.
//
//   bun scripts/docs-screenshots.ts [shot ...]
//
// Writes <name>.jpg into docs-site/assets (JPEG, 1 MB limit per asset). Needs
// macOS `sips` to convert; re-run it whenever the UI changes enough that a docs
// image is out of date. Local-only demo credentials, never real accounts.
import { chromium, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const DEMO = { email: "demo@example.com", password: "demo1234" };
const PORT = 5290;
const BASE_URL = `http://localhost:${PORT}`;
const OUT_DIR = path.resolve("docs-site/assets");
const VIEWPORT = { width: 1280, height: 800 };

interface Shot {
  name: string;
  path: string;
  /** Runs after the page loads, before the capture. */
  prepare?: (page: Page) => Promise<void>;
  /** Capture the page instead of just the viewport. */
  fullPage?: boolean;
  /** Capture only this region of the page, in CSS pixels. Kept at 2x for small UI. */
  clip?: { x: number; y: number; width: number; height: number };
  /** Like clip, but worked out from the loaded page. */
  clipFor?: (page: Page) => Promise<{ x: number; y: number; width: number; height: number }>;
  signedOut?: boolean;
}

const settle = (page: Page, ms = 700) => page.waitForTimeout(ms);
const scrollTo = async (page: Page, y: number) => {
  await page.mouse.move(760, 450);
  await page.mouse.wheel(0, y);
  await settle(page, 500);
};

const SHOTS: Shot[] = [
  { name: "login", path: "/login", signedOut: true, clip: { x: 380, y: 160, width: 520, height: 480 } },
  { name: "nav-menu", path: "/projects", clip: { x: 0, y: 90, width: 220, height: 480 } },
  { name: "projects", path: "/projects" },
  { name: "phases", path: "/projects", prepare: (page) => scrollTo(page, 560) },
  { name: "tasks", path: "/tasks" },
  { name: "task-details", path: "/tasks", prepare: (page) => scrollTo(page, 560) },
  { name: "ideas", path: "/ideas" },
  {
    name: "idea-voting",
    path: "/ideas",
    prepare: async (page) => {
      await page.getByTestId("button-vote-up").first().scrollIntoViewIfNeeded();
      await settle(page, 300);
    },
    clipFor: async (page) => {
      const box = (await page.getByTestId("button-vote-up").first().boundingBox())!;
      return { x: Math.max(0, box.x - 24), y: Math.max(0, box.y - 150), width: 480, height: 210 };
    },
  },
  {
    name: "idea-voting-open",
    path: "/ideas",
    prepare: async (page) => {
      await page.locator('[data-testid="button-vote-up"]:not([disabled])').first().scrollIntoViewIfNeeded();
      await settle(page, 300);
    },
    clipFor: async (page) => {
      const box = (await page.locator('[data-testid="button-vote-up"]:not([disabled])').first().boundingBox())!;
      return { x: Math.max(0, box.x - 24), y: Math.max(0, box.y - 150), width: 480, height: 210 };
    },
  },
  {
    name: "add-idea",
    path: "/ideas",
    prepare: async (page) => {
      await page.getByRole("button", { name: /add idea/i }).first().click();
      await settle(page);
    },
  },
  { name: "budget", path: "/budget" },
  {
    name: "budget-phase",
    path: "/budget",
    prepare: async (page) => {
      await page.getByText("Rough", { exact: true }).last().click();
      await settle(page);
      await scrollTo(page, 380);
    },
  },
  { name: "vendors", path: "/vendors" },
  { name: "floorplan", path: "/floorplan" },
  { name: "members", path: "/user-management", clip: { x: 244, y: 197, width: 490, height: 275 } },
  { name: "showcase-toolbar", path: "/public-preview", clip: { x: 730, y: 8, width: 540, height: 56 } },
  {
    name: "showcase-settings",
    path: "/public-preview",
    prepare: async (page) => {
      await page.getByTestId("button-settings-header").click();
      await settle(page);
    },
  },
  {
    name: "version-history",
    path: "/public-preview",
    prepare: async (page) => {
      await page.getByTestId("button-history").click();
      await settle(page);
    },
    clip: { x: 360, y: 280, width: 560, height: 240 },
  },
  { name: "showcase-public", path: "/showcase/{projectId}" },
  {
    name: "profile",
    path: "/profile",
    fullPage: true,
    prepare: async (page) => {
      await page.evaluate(() => document.querySelector('[data-testid="card-email-template-previews"]')?.remove());
      await settle(page, 300);
    },
  },
];

async function waitFor(url: string, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(() => child.kill("SIGKILL"), 5000).unref();
  });
}

const requested = process.argv.slice(2);
const selected = requested.length ? SHOTS.filter((shot) => requested.includes(shot.name)) : SHOTS;
if (!selected.length) {
  console.error(`Unknown shot. Choose from: ${SHOTS.map((shot) => shot.name).join(", ")}`);
  process.exit(2);
}

const dataDir = await mkdtemp(path.join(tmpdir(), "renovote-docs-shots-"));
const server = spawn("bun", ["server/dev.ts"], {
  stdio: "ignore",
  env: {
    ...process.env,
    NODE_ENV: "development",
    DEPLOYMENT_MODE: "selfhost",
    DATA_DIR: dataDir,
    DATABASE_URL: `file:${path.join(dataDir, "app.db")}`,
    DATABASE_PROVIDER: "libsql",
    ASSET_STORAGE_PROVIDER: "local",
    ASSET_DIR: path.join(dataDir, "assets"),
    PORT: String(PORT),
    API_PORT: String(PORT + 1),
    BASE_URL,
    BETTER_AUTH_URL: BASE_URL,
    DB_FORCE_RESEED: "true",
    SEED_DEMO_PASSWORD: DEMO.password,
    AUTH_DEV_AUTOLOGIN: "false",
    TRUST_USER_HEADER: "false",
  },
});

const failures: string[] = [];
try {
  await waitFor(`http://127.0.0.1:${PORT}/api/status/health`);
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    const anonymous = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
    const signIn = await context.request.post(`${BASE_URL}/api/auth/sign-in/email`, {
      headers: { Origin: BASE_URL },
      data: { ...DEMO, rememberMe: false },
    });
    if (!signIn.ok()) throw new Error(`Demo sign-in failed: ${signIn.status()}`);

    const directory = await context.request.get(`${BASE_URL}/api/public-addresses`);
    const projectId = directory.ok() ? (await directory.json())?.[0]?.projects?.[0]?.id : undefined;

    for (const shot of selected) {
      const page = await (shot.signedOut ? anonymous : context).newPage();
      try {
        await page.goto(`${BASE_URL}${shot.path.replace("{projectId}", projectId ?? "")}`, { waitUntil: "networkidle" });
        await settle(page);
        await shot.prepare?.(page);
        const png = path.join(tmpdir(), `${shot.name}.png`);
        await page.screenshot({ path: png, fullPage: shot.fullPage ?? false, clip: shot.clipFor ? await shot.clipFor(page) : shot.clip });
        const out = path.join(OUT_DIR, `${shot.name}.jpg`);
        // Full-viewport shots are captured at 2x and stored at 1280 wide; crops keep the extra detail.
        const resize = shot.clip || shot.clipFor ? [] : ["--resampleWidth", String(VIEWPORT.width)];
        const converted = spawnSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "72", ...resize, png, "--out", out], { encoding: "utf8" });
        if (converted.status !== 0) throw new Error(converted.stderr);
        console.log(`✓ ${path.relative(process.cwd(), out)}`);
      } catch (error) {
        failures.push(`${shot.name}: ${(error as Error).message}`);
        console.error(`✗ ${shot.name}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await stop(server);
  await rm(dataDir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n${failures.join("\n")}`);
  process.exit(1);
}
