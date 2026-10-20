import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

// Selfhost must be completely inert: even with both help settings present, nothing is
// reported and nothing is exposed.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-help-selfhost-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "selfhost";
process.env.NODE_ENV = "development";
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";
process.env.HELP_URL = "https://help.example.test";
process.env.HELP_TENANT_KEY = "selfhost-should-ignore-this";

const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
const { createApp } = await import("../../server/http/app");
await bootstrapDatabase({ skipSeed: true });
const app = createApp();

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

describe("help on a selfhost instance", () => {
  it("reports help as off and never mentions a help URL", async () => {
    const response = await app.request("/api/session/status");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.features.help).toBe(false);
    expect(body.features).not.toHaveProperty("helpUrl");
    expect(JSON.stringify(body)).not.toContain("help.example.test");
  });

  it("answers 404 on the token route", async () => {
    const response = await app.request("/api/help/token", { method: "POST" });
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("token");
  });
});
