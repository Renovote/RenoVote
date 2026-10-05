// Captures the marketing screenshots used by dist/showcase/ from a throwaway
// demo instance (selfhost mode, seeded sample project, demo user).
//
//   bun scripts/showcase-capture.ts
//
// Output: dist/showcase/screenshots/<name>.png (1280x720 viewport shots, plus
// 390x844 phone shots prefixed "m-"). Uses its own temp data dir and ports, so
// repository-local data/ and .env are never read or wiped.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const CLIENT_PORT = 5210;
const BASE_URL = `http://localhost:${CLIENT_PORT}`;
const OUT_DIR = path.resolve("dist/showcase/screenshots");
const DEMO = { email: "demo@example.com", password: "demo1234" };

const SHOTS = [
  { name: "projects", path: "/projects" },
  { name: "tasks", path: "/tasks" },
  { name: "ideas", path: "/ideas" },
  { name: "budget", path: "/budget" },
  { name: "vendors", path: "/vendors" },
  { name: "floorplan", path: "/floorplan" },
  { name: "members", path: "/user-management" },
  { name: "preview", path: "/public-preview" },
];

async function waitFor(url: string): Promise<void> {
  const deadline = Date.now() + 90_000;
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

const dataDir = await mkdtemp(path.join(tmpdir(), "renovote-showcase-"));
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
    PORT: String(CLIENT_PORT),
    API_PORT: String(CLIENT_PORT + 1),
    BASE_URL,
    BETTER_AUTH_URL: BASE_URL,
    DB_FORCE_RESEED: "true",
    SEED_DEMO_PASSWORD: DEMO.password,
    AUTH_DEV_AUTOLOGIN: "false",
    TRUST_USER_HEADER: "false",
  },
});

try {
  await waitFor(`http://127.0.0.1:${CLIENT_PORT}/api/status/health`);
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  for (const device of [
    { prefix: "", viewport: { width: 1280, height: 720 }, hasTouch: false },
    { prefix: "m-", viewport: { width: 390, height: 844 }, hasTouch: true },
  ]) {
    const context = await browser.newContext({ viewport: device.viewport, hasTouch: device.hasTouch, deviceScaleFactor: 2 });
    const signIn = await context.request.post(`${BASE_URL}/api/auth/sign-in/email`, {
      headers: { Origin: BASE_URL },
      data: { ...DEMO, rememberMe: false },
    });
    if (!signIn.ok()) throw new Error(`Sign-in failed: ${signIn.status()}`);

    const directory = await context.request.get(`${BASE_URL}/api/public-addresses`);
    const projectId = (await directory.json())?.[0]?.projects?.[0]?.id;
    const shots = projectId ? [{ name: "showcase", path: `/showcase/${projectId}` }, ...SHOTS] : SHOTS;

    for (const shot of shots) {
      const page = await context.newPage();
      await page.goto(`${BASE_URL}${shot.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      const file = path.join(OUT_DIR, `${device.prefix}${shot.name}.png`);
      await page.screenshot({ path: file }); // viewport only: framed like a browser window
      console.log(`✓ ${path.relative(process.cwd(), file)}`);
      await page.close();
    }
    await context.close();
  }
  await browser.close();
} finally {
  server.kill("SIGTERM");
  await rm(dataDir, { recursive: true, force: true });
}
