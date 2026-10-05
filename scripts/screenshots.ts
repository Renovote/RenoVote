// Renders every client screen to a PNG under dist/screens/<web|mobile>/<scenario>/
// against the real app (API + Vite), once per run mode:
//
//   demo           selfhost mode, seeded sample project, demo user
//   selfhost       selfhost mode, configured admin account, no sample project
//   clean-install  default (commercial) mode on a freshly wiped database
//
//   bun run screenshots [scenario ...]
//
// Each scenario gets its own throwaway data directory and ports, so your
// repository-local data/ and .env are never read or wiped.
import { chromium, type BrowserContext } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

interface Scenario {
  name: string;
  deploymentMode: "selfhost" | "commercial";
  forceReseed: boolean;
  login: { email: string; password: string };
}

// Local-only test credentials for the throwaway instances started below.
const ADMIN = { email: "admin@example.com", password: "screenshots-admin-1234" };
const DEMO = { email: "demo@example.com", password: "demo1234" };

const SCENARIOS: Scenario[] = [
  { name: "demo", deploymentMode: "selfhost", forceReseed: true, login: DEMO },
  { name: "selfhost", deploymentMode: "selfhost", forceReseed: true, login: ADMIN },
  { name: "clean-install", deploymentMode: "commercial", forceReseed: true, login: ADMIN },
];

const PUBLIC_SCREENS = [
  { name: "home", path: "/" },
  { name: "login", path: "/login" },
  { name: "accept-invitation", path: "/accept-invitation" },
  { name: "public-directory", path: "/public" },
];

const APP_SCREENS = [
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
  { name: "web", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

const OUT_ROOT = path.resolve("dist/screens");
const BASE_PORT = 5190;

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

async function capture(context: BrowserContext, baseUrl: string, outDir: string, screens: typeof PUBLIC_SCREENS, failures: string[]) {
  for (const screen of screens) {
    const page = await context.newPage();
    try {
      await page.goto(`${baseUrl}${screen.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600); // let route transitions and entrance animations settle
      const file = path.join(outDir, `${screen.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(`✓ ${path.relative(process.cwd(), file)}`);
    } catch (error) {
      const label = path.relative(OUT_ROOT, path.join(outDir, screen.name));
      failures.push(`${label}: ${(error as Error).message}`);
      console.error(`✗ ${label}`);
    } finally {
      await page.close();
    }
  }
}

async function runScenario(scenario: Scenario, index: number, failures: string[]): Promise<void> {
  const clientPort = BASE_PORT + index * 2;
  const baseUrl = `http://localhost:${clientPort}`;
  const dataDir = await mkdtemp(path.join(tmpdir(), `renovote-shots-${scenario.name}-`));
  // Fresh output per viewport; also drops the older flat <scenario>/ layout.
  await rm(path.join(OUT_ROOT, scenario.name), { recursive: true, force: true });
  for (const viewport of VIEWPORTS) {
    const outDir = path.join(OUT_ROOT, viewport.name, scenario.name);
    await rm(outDir, { recursive: true, force: true });
    await mkdir(outDir, { recursive: true });
  }
  console.log(`\n── ${scenario.name} (${scenario.deploymentMode}) ──`);

  const server = spawn("bun", ["server/dev.ts"], {
    stdio: "ignore",
    env: {
      ...process.env,
      NODE_ENV: "development",
      DEPLOYMENT_MODE: scenario.deploymentMode,
      DATA_DIR: dataDir,
      DATABASE_URL: `file:${path.join(dataDir, "app.db")}`,
      DATABASE_PROVIDER: "libsql",
      ASSET_STORAGE_PROVIDER: "local",
      ASSET_DIR: path.join(dataDir, "assets"),
      PORT: String(clientPort),
      API_PORT: String(clientPort + 1),
      BASE_URL: baseUrl,
      BETTER_AUTH_URL: baseUrl,
      DB_FORCE_RESEED: scenario.forceReseed ? "true" : "false",
      SEED_ADMIN_EMAIL: ADMIN.email,
      SEED_ADMIN_PASSWORD: ADMIN.password,
      SEED_DEMO_PASSWORD: DEMO.password,
      AUTH_DEV_AUTOLOGIN: "false",
      TRUST_USER_HEADER: "false",
    },
  });

  try {
    await waitFor(`http://127.0.0.1:${clientPort}/api/status/health`);
    const browser = await chromium.launch();
    try {
      for (const viewport of VIEWPORTS) {
        const outDir = path.join(OUT_ROOT, viewport.name, scenario.name);
        const options = {
          viewport: { width: viewport.width, height: viewport.height },
          hasTouch: viewport.name === "mobile",
          deviceScaleFactor: 2,
        };

        // Signed-out screens first, in a context with no session.
        const anonymous = await browser.newContext(options);
        await capture(anonymous, baseUrl, outDir, PUBLIC_SCREENS, failures);
        await anonymous.close();

        // Then sign in and capture the app itself.
        const context = await browser.newContext(options);
        const signIn = await context.request.post(`${baseUrl}/api/auth/sign-in/email`, {
          headers: { Origin: baseUrl },
          data: { ...scenario.login, rememberMe: false },
        });
        if (!signIn.ok()) throw new Error(`Sign-in failed for ${scenario.name}: ${signIn.status()}`);

        const screens = [...APP_SCREENS];
        const directory = await context.request.get(`${baseUrl}/api/public-addresses`);
        const projectId = directory.ok() ? (await directory.json())?.[0]?.projects?.[0]?.id : undefined;
        if (projectId) screens.unshift({ name: "showcase", path: `/showcase/${projectId}` });
        else console.log(`  (no published project in ${scenario.name}; skipping showcase)`);

        await capture(context, baseUrl, outDir, screens, failures);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    await stop(server);
    await rm(dataDir, { recursive: true, force: true });
  }
}

const requested = process.argv.slice(2);
const selected = requested.length ? SCENARIOS.filter((s) => requested.includes(s.name)) : SCENARIOS;
if (!selected.length) {
  console.error(`Unknown scenario. Choose from: ${SCENARIOS.map((s) => s.name).join(", ")}`);
  process.exit(2);
}

const failures: string[] = [];
for (const [index, scenario] of selected.entries()) {
  try {
    await runScenario(scenario, index, failures);
  } catch (error) {
    failures.push(`${scenario.name}: ${(error as Error).message}`);
    console.error(`✗ ${scenario.name}: ${(error as Error).message}`);
  }
}

if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n${failures.join("\n")}`);
  process.exit(1);
}
