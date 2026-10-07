import { describe, expect, it } from "vitest";
import { resolveHelpConfig, resolveHelpOrigin } from "../../server/config/help";

const on = { deploymentMode: "commercial" as const, helpUrl: "https://renovote.com", tenantKey: "secret-key" };

describe("HELP_URL", () => {
  it("accepts an https origin, with or without a trailing slash", () => {
    expect(resolveHelpOrigin("https://renovote.com")).toBe("https://renovote.com");
    expect(resolveHelpOrigin("https://renovote.com/")).toBe("https://renovote.com");
  });

  it("accepts http only for localhost", () => {
    expect(resolveHelpOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(resolveHelpOrigin("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
    expect(resolveHelpOrigin("http://renovote.com")).toBeNull();
  });

  it("rejects anything that is not a bare origin", () => {
    for (const value of ["", undefined, "renovote.com", "ftp://renovote.com", "https://renovote.com/help", "https://renovote.com?x=1", "https://renovote.com/#top", "https://user:pw@renovote.com"]) {
      expect(resolveHelpOrigin(value), String(value)).toBeNull();
    }
  });
});

describe("help config", () => {
  it("is on for a commercial deployment with a valid URL and a key", () => {
    const help = resolveHelpConfig(on);
    expect(help.enabled).toBe(true);
    expect(help.url).toBe("https://renovote.com");
    expect(help.tenantKey).toBe("secret-key");
  });

  it("is off on selfhost, even when both settings are present", () => {
    const help = resolveHelpConfig({ ...on, deploymentMode: "selfhost" });
    expect(help.enabled).toBe(false);
    expect(help.url).toBeNull();
    expect(help.tenantKey).toBeNull();
  });

  it("is off when either setting is missing or the URL is not usable", () => {
    expect(resolveHelpConfig({ ...on, tenantKey: undefined }).enabled).toBe(false);
    expect(resolveHelpConfig({ ...on, helpUrl: undefined }).enabled).toBe(false);
    expect(resolveHelpConfig({ ...on, helpUrl: "http://renovote.com" }).enabled).toBe(false);
  });

  it("keeps the signing key out of logs and JSON", () => {
    const help = resolveHelpConfig(on);
    expect(JSON.stringify(help)).not.toContain("secret-key");
    expect(JSON.stringify({ help })).not.toContain("secret-key");
    expect(Object.keys(help)).not.toContain("tenantKey");
  });
});
