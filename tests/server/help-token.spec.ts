import { describe, expect, it } from "vitest";
import { HELP_TOKEN_TTL_SECONDS, mintHelpToken } from "../../server/services/help-token";

// The test vector from the control plane's docs-contract/help-embed.md.
const VECTOR_KEY = "test-key-do-not-use";
const VECTOR_TOKEN =
  "eyJ2IjoxLCJ0aWQiOiJ0ZW5hbnRfdGVzdCIsInVpZCI6InVzZXJfdGVzdCIsImVtYWlsIjoiYWRhQGV4YW1wbGUuY29tIiwibmFtZSI6IkFkYSIsInBsYW4iOiJwcm8iLCJpYXQiOjE3OTAwMDAwMDAsImV4cCI6MTc5MDAwMDYwMH0.YXufwot1EmAhD2ZzaJCPNy8ch1nOBzzrHGTUDMjYkuo";

const base = { key: VECTOR_KEY, tenantId: "tenant_test", userId: "user_test", email: "ada@example.com", plan: "pro" };
const decode = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));

describe("help token", () => {
  it("matches the contract's test vector exactly", async () => {
    const token = await mintHelpToken({ ...base, name: "Ada", now: () => 1_790_000_000_000 });
    expect(token).toBe(VECTOR_TOKEN);
  });

  it("expires after ten minutes and uses base64url without padding", async () => {
    const token = await mintHelpToken({ ...base, name: "Ada", now: () => 1_790_000_000_999 });
    const payload = decode(token);
    expect(payload.iat).toBe(1_790_000_000);
    expect(payload.exp - payload.iat).toBe(HELP_TOKEN_TTL_SECONDS);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it("never lets the lifetime exceed ten minutes", async () => {
    const payload = decode(await mintHelpToken({ ...base, ttlSeconds: 86_400, now: () => 1_790_000_000_000 }));
    expect(payload.exp - payload.iat).toBe(600);
  });

  it("leaves the name out when there is none", async () => {
    const payload = decode(await mintHelpToken({ ...base, name: null, now: () => 1_790_000_000_000 }));
    expect(payload).not.toHaveProperty("name");
    expect(Object.keys(payload)).toEqual(["v", "tid", "uid", "email", "plan", "iat", "exp"]);
  });

  it("signs with the key it is given", async () => {
    const other = await mintHelpToken({ ...base, key: "another-key", name: "Ada", now: () => 1_790_000_000_000 });
    expect(other.split(".")[0]).toBe(VECTOR_TOKEN.split(".")[0]);
    expect(other.split(".")[1]).not.toBe(VECTOR_TOKEN.split(".")[1]);
  });
});
