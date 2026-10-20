import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { ENTITLEMENT_LIMITS } from "../../contracts/entitlements";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

// MCP access follows the plan: Pro and Business, and every self-hosted workspace.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-mcp-plan-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.NODE_ENV = "development";
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";
process.env.OAUTH_TENANT_ID = "tenant_test";
process.env.OAUTH_CLIENT_ID = "client-test";
process.env.OAUTH_CLIENT_SECRET = "client-secret-test";
process.env.HELP_MCP_TENANT_KEY = "a-test-key-not-for-use";

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

async function appFor(mode: "commercial" | "selfhost", tier?: string) {
  vi.resetModules();
  process.env.DEPLOYMENT_MODE = mode;
  if (tier) process.env.PLAN_TIER = tier;
  else delete process.env.PLAN_TIER;
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  await bootstrapDatabase({ skipSeed: true });
  const { createApp } = await import("../../server/http/app");
  const { default: tokenRoutes } = await import("../../server/http/routes/mcp-tokens");
  const tokens = new Hono();
  tokens.use("*", async (c, next) => {
    c.set("user" as never, { id: "u1", claims: { sub: "u1" } } as never);
    await next();
  });
  tokens.route("/", tokenRoutes);
  const post = () => createApp().request("http://localhost:5001/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  // A delegation the help chat could have sent; the key is wrong on purpose, since the plan gate answers first.
  const postDelegation = () =>
    createApp().request("http://localhost:5001/mcp", { method: "POST", headers: { "content-type": "application/json", authorization: "RVHelp e30.e30" }, body: "{}" });
  return { post, postDelegation, listTokens: () => tokens.request("/api/mcp-tokens") };
}

describe("plan table", () => {
  it("is on for Pro and Business, off for Free and Plus", () => {
    expect(ENTITLEMENT_LIMITS.free.mcpAccess).toBe(false);
    expect(ENTITLEMENT_LIMITS.plus.mcpAccess).toBe(false);
    expect(ENTITLEMENT_LIMITS.pro.mcpAccess).toBe(true);
    expect(ENTITLEMENT_LIMITS.business.mcpAccess).toBe(true);
  });

  it("is off in the public demo, on for self-hosting", async () => {
    const { DEMO_ENTITLEMENTS } = await import("../../server/entitlements");
    const { UNLIMITED_ENTITLEMENTS } = await import("../../contracts/entitlements");
    expect(DEMO_ENTITLEMENTS.mcpAccess).toBe(false);
    expect(UNLIMITED_ENTITLEMENTS.mcpAccess).toBe(true);
  });
});

describe("gating on a running workspace", () => {
  for (const tier of ["free", "plus"]) {
    it(`${tier}: /mcp and the token routes say it isn't in the plan`, async () => {
      const { post, postDelegation, listTokens } = await appFor("commercial", tier);
      const response = await post();
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe("plan_limit");
      // The help chat's signed requests are turned away at the same gate, before anything is verified.
      const delegated = await postDelegation();
      expect(delegated.status).toBe(403);
      expect((await delegated.json()).code).toBe("plan_limit");
      const tokens = await listTokens();
      expect(tokens.status).toBe(403);
      expect((await tokens.json()).message).toMatch(/Upgrade to Pro/);
    });
  }

  for (const tier of ["pro", "business"]) {
    it(`${tier}: past the plan gate (a token is then required)`, async () => {
      const { post, listTokens } = await appFor("commercial", tier);
      expect((await post()).status).toBe(401);
      expect((await listTokens()).status).toBe(200);
    });
  }

  it("self-hosted: always available, but it has no help chat, so it does not know RVHelp", async () => {
    const { post, postDelegation, listTokens } = await appFor("selfhost");
    expect((await post()).status).toBe(401);
    expect((await listTokens()).status).toBe(200);
    const delegated = await postDelegation();
    expect(delegated.status).toBe(401);
    expect(delegated.headers.get("www-authenticate")).toMatch(/^RVHelp/);
  });
});
