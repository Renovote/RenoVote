import { describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

describe("session lookup scope", () => {
  it("only looks up the session for /api requests, not public files or pages", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "session-scope-"));
    process.env.DEPLOYMENT_MODE = "selfhost";
    process.env.DATA_DIR = dir;
    process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
    process.env.BASE_URL = process.env.BETTER_AUTH_URL = "http://127.0.0.1:4000";
    const { auth } = await import("../../server/auth");
    const { createApp } = await import("../../server/http/app");
    const getSession = vi.spyOn(auth.api, "getSession").mockResolvedValue(null as never);
    const app = createApp();
    app.get("/assets/:key{.+}", (c) => c.text("img"));
    app.get("/dashboard", (c) => c.text("page"));

    await app.request("/assets/tasks/1234-photo.jpg", { headers: { cookie: "x=y" } });
    await app.request("/dashboard");
    expect(getSession).not.toHaveBeenCalled();

    await app.request("/api/projects");
    expect(getSession).toHaveBeenCalledTimes(1);
    getSession.mockRestore();
  });
});
