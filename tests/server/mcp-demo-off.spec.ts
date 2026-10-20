import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

// The public demo has no MCP: no tokens can be made, and a token that somehow
// exists is refused. The plan is set to Business to show the plan makes no difference.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-mcp-demo-off-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.PLAN_TIER = "business";
process.env.SEED_PROFILE = "demo";
process.env.NODE_ENV = "test";
process.env.AUTH_JWT_SECRET = "demo-test-secret-not-real";
process.env.BASE_URL = "https://demo.example.test";
process.env.BETTER_AUTH_URL = "https://demo.example.test";

let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
let sandbox: typeof import("../../server/services/demo-sandbox");
let dbm: typeof import("../../server/db");
let cookie = "";
let userId = "";

const ORIGIN = "https://demo.example.test";

beforeAll(async () => {
  const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
  await bootstrapDatabase();
  app = (await import("../../server/http/app")).createApp();
  sandbox = await import("../../server/services/demo-sandbox");
  dbm = await import("../../server/db");
  const created = await sandbox.createSandbox(Date.now(), { maxActive: 1000, maxPerMinute: 1000, lifetimeMs: 3_600_000 });
  if (!created.ok) throw new Error("no copy");
  cookie = `rv_demo=${created.token}`;
  userId = created.userId;
}, 60_000);

afterAll(async () => {
  dbm?.connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

const call = (method: string, url: string, headers: Record<string, string> = {}, body?: unknown) =>
  app.request(`${ORIGIN}${url}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });

describe("MCP in the public demo", () => {
  it("reports MCP access as off, whatever the plan", async () => {
    const response = await call("GET", "/api/entitlements/features", { cookie });
    expect((await response.json()).mcpAccess).toBe(false);
  });

  it("lets a visitor with their own copy neither make, list nor read the activity of tokens", async () => {
    for (const [method, url, body] of [
      ["POST", "/api/mcp-tokens", { name: "x", role: "contributor" }],
      ["GET", "/api/mcp-tokens", undefined],
      ["GET", "/api/mcp-tokens/activity", undefined],
      ["DELETE", "/api/mcp-tokens/abc", undefined],
    ] as const) {
      const response = await call(method, url, { cookie }, body);
      expect(response.status, `${method} ${url}`).toBe(403);
    }
  });

  it("refuses the shared read-only view too", async () => {
    expect((await call("POST", "/api/mcp-tokens", {}, { name: "x", role: "read_only" })).status).toBe(403);
    expect((await call("GET", "/api/mcp-tokens")).status).toBe(403);
  });

  it("answers /mcp with 403 before it even looks at a token", async () => {
    const rpc = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    expect((await call("POST", "/mcp", headers, rpc)).status).toBe(403);
    expect((await call("POST", "/mcp", { ...headers, authorization: "Bearer rvmcp_anything" }, rpc)).status).toBe(403);
  });

  it("turns the help chat's signed requests away too", async () => {
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "RVHelp e30.e30" };
    expect((await call("POST", "/mcp", headers, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status).toBe(403);
    const { Hono } = await import("hono");
    const { registerMcpRoute } = await import("../../server/mcp/route");
    const bare = new Hono();
    registerMcpRoute(bare as never);
    const response = await bare.request(`${ORIGIN}/mcp`, { method: "POST", headers, body: "{}" });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("plan_limit");
  });

  it("refuses even a real, valid token, and the plan gate alone is enough to do it", async () => {
    // Made directly, as if one had existed before the workspace became a demo.
    const { createToken } = await import("../../server/mcp/tokens");
    const { secret } = await createToken({ userId, name: "planted", role: "contributor", expiresInDays: 1 });
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${secret}` };
    const rpc = { jsonrpc: "2.0", id: 1, method: "tools/list" };

    // In the full app the demo's own write guard answers first.
    expect((await call("POST", "/mcp", headers, rpc)).status).toBe(403);

    // With the guard out of the way, the plan gate still refuses: two independent locks.
    const { Hono } = await import("hono");
    const { registerMcpRoute } = await import("../../server/mcp/route");
    const bare = new Hono();
    registerMcpRoute(bare as never);
    const response = await bare.request(`${ORIGIN}/mcp`, { method: "POST", headers, body: JSON.stringify(rpc) });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("plan_limit");
  });
});
