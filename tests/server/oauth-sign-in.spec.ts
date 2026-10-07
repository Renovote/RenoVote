import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

// A commercial tenant signing in through the control plane. The issuer is a host that is never
// contacted: the endpoints are explicit, so building the sign-in URL needs no network at all.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-oauth-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.NODE_ENV = "development";
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";
process.env.OAUTH_TENANT_ID = "tenant_test";
process.env.OAUTH_CLIENT_ID = "client-test";
process.env.OAUTH_CLIENT_SECRET = "client-secret-test";
process.env.OAUTH_ISSUER_URL = "https://sso.example.test";

const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
const { createApp } = await import("../../server/http/app");
const { runtimeConfig } = await import("../../server/config/runtime");
await bootstrapDatabase({ skipSeed: true });
const app = createApp();

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

function signIn(body: Record<string, unknown>) {
  return app.request("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:5001" },
    body: JSON.stringify({ provider: "openstarterkit", callbackURL: "/dashboard", ...body }),
  });
}

describe("control plane sign-in", () => {
  it("derives its endpoints from the issuer instead of discovering them", () => {
    expect(runtimeConfig.oauth.authorizationUrl).toBe("https://sso.example.test/api/auth/oauth2/authorize");
    expect(runtimeConfig.oauth.tokenUrl).toBe("https://sso.example.test/api/auth/oauth2/token");
    expect(runtimeConfig.oauth.userInfoUrl).toBe("https://sso.example.test/api/auth/oauth2/userinfo");
    expect(runtimeConfig.oauth.verifyUrl).toBe("https://sso.example.test/api/tenant/verify");
  });

  it("starts the code flow with PKCE and this tenant's callback", async () => {
    const response = await signIn({});
    expect(response.status).toBe(200);
    const { url } = (await response.json()) as { url: string };
    const authorize = new URL(url);
    expect(`${authorize.origin}${authorize.pathname}`).toBe("https://sso.example.test/api/auth/oauth2/authorize");
    expect(authorize.searchParams.get("client_id")).toBe("client-test");
    expect(authorize.searchParams.get("response_type")).toBe("code");
    expect(authorize.searchParams.get("redirect_uri")).toBe("http://localhost:5001/api/auth/callback/openstarterkit");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorize.searchParams.get("code_challenge")).toBeTruthy();
    expect(authorize.searchParams.get("state")).toBeTruthy();
    expect(authorize.searchParams.get("scope")).toContain("openid");
    expect(authorize.searchParams.has("prompt")).toBe(false);
  });

  it("passes prompt=none through for the silent attempt", async () => {
    const response = await signIn({ errorCallbackURL: "/login?sso=skip", additionalParams: { prompt: "none" } });
    expect(response.status).toBe(200);
    const { url } = (await response.json()) as { url: string };
    expect(new URL(url).searchParams.get("prompt")).toBe("none");
  });

  it("no longer serves the removed plugin sign-in route", async () => {
    const response = await app.request("/api/auth/sign-in/oauth2", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:5001" },
      body: JSON.stringify({ providerId: "openstarterkit", callbackURL: "/dashboard" }),
    });
    expect(response.status).toBe(404);
  });
});
