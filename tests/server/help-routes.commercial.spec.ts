import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-help-commercial-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.PLAN_TIER = "pro";
process.env.NODE_ENV = "development";
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";
process.env.OAUTH_TENANT_ID = "tenant_test";
process.env.OAUTH_CLIENT_ID = "client-test";
process.env.OAUTH_CLIENT_SECRET = "client-secret-test";
process.env.HELP_URL = "https://help.example.test/";
process.env.HELP_TENANT_KEY = "test-key-do-not-use";

const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
const { createApp } = await import("../../server/http/app");
const { default: helpRoutes } = await import("../../server/http/routes/help");
await bootstrapDatabase({ skipSeed: true });

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

// The token route needs a signed-in user; a stub sets one so the route's own gating is what is tested.
function withUser(user?: Record<string, unknown>) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    if (user) c.set("user" as never, user as never);
    await next();
  });
  app.route("/", helpRoutes);
  return app;
}

describe("help token name", () => {
  it("leaves the name out when the person never set one", async () => {
    const response = await withUser({ id: "user-2", email: "new@example.com", name: "User" }).request("/api/help/token", { method: "POST" });
    const { token } = await response.json();
    const payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
    expect(payload).not.toHaveProperty("name");
  });
});

describe("help on a commercial instance", () => {
  it("reports help as on with the control plane's origin, and nothing secret", async () => {
    const response = await createApp().request("/api/session/status");
    const body = await response.json();
    expect(body.features.help).toBe(true);
    expect(body.features.helpUrl).toBe("https://help.example.test");
    expect(JSON.stringify(body)).not.toContain("test-key-do-not-use");
  });

  it("requires a signed-in user for the token", async () => {
    const response = await withUser().request("/api/help/token", { method: "POST" });
    expect(response.status).toBe(401);
  });

  it("mints a token for the signed-in user from the session and runtime config", async () => {
    const app = withUser({ id: "user-1", email: "ada@example.com", name: "Ada" });
    const response = await app.request("/api/help/token", { method: "POST" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const { token } = await response.json();
    const [body, signature] = token.split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    expect(payload).toMatchObject({ v: 1, tid: "tenant_test", uid: "user-1", email: "ada@example.com", name: "Ada", plan: "pro" });
    expect(payload.exp - payload.iat).toBe(600);

    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("test-key-do-not-use"), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, Buffer.from(signature, "base64url"), new TextEncoder().encode(body));
    expect(valid).toBe(true);
  });
});
