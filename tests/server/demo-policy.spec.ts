import { afterAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { demoVerdict } from "../../server/config/demo-policy";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(0) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-demo-policy-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "selfhost";
process.env.NODE_ENV = "test";
process.env.BASE_URL = "http://localhost:5011";
process.env.BETTER_AUTH_URL = "http://localhost:5011";

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});


describe("what a visitor may do", () => {
  it("always lets anyone read", () => {
    for (const viewer of ["sandbox", "shared"] as const) {
      expect(demoVerdict("GET", "/api/projects", viewer)).toEqual({ allowed: true });
      expect(demoVerdict("HEAD", "/api/projects/x/ideas", viewer)).toEqual({ allowed: true });
    }
  });

  it("lets a private copy be changed and keeps the shared view read-only", () => {
    expect(demoVerdict("PATCH", "/api/ideas/abc", "sandbox")).toEqual({ allowed: true });
    expect(demoVerdict("POST", "/api/tasks", "sandbox")).toEqual({ allowed: true });
    expect(demoVerdict("DELETE", "/api/projects/abc", "sandbox")).toEqual({ allowed: true });
    expect(demoVerdict("PATCH", "/api/ideas/abc", "shared")).toEqual({ allowed: false, reason: "shared-readonly" });
    expect(demoVerdict("POST", "/api/tasks", "shared")).toEqual({ allowed: false, reason: "shared-readonly" });
  });

  it("accepts ratings in the shared view so they can be thanked, and nothing else beside them", () => {
    for (const [method, path] of [["PUT", "/api/ideas/i1/score"], ["DELETE", "/api/ideas/i1/score"], ["PUT", "/api/decisions/d1/ballot"], ["POST", "/api/decisions/d1/ballot/submit"]]) {
      expect(demoVerdict(method, path, "shared"), `${method} ${path}`).toEqual({ allowed: false, reason: "rating" });
      expect(demoVerdict(method, path, "sandbox")).toEqual({ allowed: true });
    }
    expect(demoVerdict("POST", "/api/decisions/d1/winner", "shared")).toEqual({ allowed: false, reason: "shared-readonly" });
  });

  it("refuses inviting people, changing members and email, even in a private copy", () => {
    const blocked = [
      ["POST", "/api/projects/p1/invitations"],
      ["POST", "/api/projects/p1/invitations/i1/resend"],
      ["PATCH", "/api/projects/p1/members/m1/role"],
      ["DELETE", "/api/projects/p1/members/m1"],
      ["POST", "/api/addresses/a1/invitations"],
      ["POST", "/api/addresses/a1/memberships"],
      ["PATCH", "/api/addresses/a1/memberships/m1/role"],
      ["POST", "/api/invitations/tok/accept"],
      ["POST", "/api/public/invitations/tok/resend"],
      ["PUT", "/api/email-templates/welcome"],
    ] as const;
    for (const [method, pathname] of blocked) {
      expect(demoVerdict(method, pathname, "sandbox"), `${method} ${pathname}`).toEqual({ allowed: false, reason: "blocked" });
    }
  });

  it("never creates or ends a session", () => {
    for (const [method, pathname] of [
      ["POST", "/api/auth/sign-in/email"],
      ["POST", "/api/auth/sign-up/email"],
      ["POST", "/api/auth/sign-out"],
      ["POST", "/api/auth/backup-login"],
      ["GET", "/api/auth/callback/oauth2"],
      ["GET", "/api/auth/sign-in/social"],
      ["PATCH", "/api/auth/user"],
    ] as const) {
      expect(demoVerdict(method, pathname, "sandbox"), `${method} ${pathname}`).toEqual({ allowed: false, reason: "auth" });
    }
    expect(demoVerdict("GET", "/api/auth/user", "sandbox")).toEqual({ allowed: true });
  });

  it("always lets a visitor use the controls for their own copy", () => {
    expect(demoVerdict("POST", "/api/demo/reset", "shared")).toEqual({ allowed: true });
    expect(demoVerdict("POST", "/api/demo/reset", "sandbox")).toEqual({ allowed: true });
  });
});

// The safety net: whatever routes the app has today, and any added later, are
// held against the rule. Nothing that sends mail, invites someone or touches an
// account is reachable from a private copy; nothing changes in the shared view.
describe("against every route the app registers", () => {
  const concrete = (pattern: string) => pattern.replace(/:[A-Za-z]+(\{[^}]*\})?/g, "x");

  it("refuses every change from the shared view", async () => {
    const { createApp } = await import("../../server/http/app");
    const writes = createApp().routes.filter((route) => !["GET", "HEAD", "OPTIONS", "ALL"].includes(route.method));
    expect(writes.length).toBeGreaterThan(50);
    const open = writes
      .map((route) => `${route.method} ${concrete(route.path)}`)
      .filter((key) => {
        const [method, pathname] = key.split(" ");
        return demoVerdict(method, pathname, "shared").allowed && !pathname.startsWith("/api/demo");
      });
    expect(open).toEqual([]);
  });

  it("refuses everything that invites, adds people or sends mail from a private copy", async () => {
    const { createApp } = await import("../../server/http/app");
    const writes = createApp().routes.filter((route) => !["GET", "HEAD", "OPTIONS", "ALL"].includes(route.method));
    const people = writes
      .map((route) => ({ method: route.method, pathname: concrete(route.path) }))
      .filter(({ pathname }) => /invitation|membership|\/members|email-template|\/auth\//.test(pathname));
    expect(people.length).toBeGreaterThan(10);
    const open = people.filter(({ method, pathname }) => demoVerdict(method, pathname, "sandbox").allowed);
    expect(open).toEqual([]);
  });
});
