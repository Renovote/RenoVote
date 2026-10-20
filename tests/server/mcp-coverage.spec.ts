import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

// Every route the app registers is either an MCP tool or listed, with a reason, as
// one that is not. A route added later fails this until someone decides which.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-mcp-coverage-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "selfhost";
process.env.NODE_ENV = "development";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";

const { createApp } = await import("../../server/http/app");
const { MCP_TOOLS, MCP_EXCLUDED, inputSchemaFor } = await import("../../server/mcp/tools");
const { toolsForRole } = await import("../../server/mcp/server");

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

/** `/api/tasks/:taskId/costs` and `/api/tasks/:id/costs` are the same route. */
const normalise = (route: string) => route.replace(/:[A-Za-z]+(\{[^}]*\})?/g, ":p");

const app = createApp();
const routes = [...new Set(app.routes.filter((route) => route.method !== "ALL").map((route) => `${route.method} ${normalise(route.path)}`))];
const toolRoutes = new Map(MCP_TOOLS.map((tool) => [`${tool.method} ${normalise(tool.path)}`, tool.name]));

describe("MCP coverage", () => {
  it("covers every route, or says why not", () => {
    const uncovered = routes.filter((route) => !toolRoutes.has(route) && !MCP_EXCLUDED.some((rule) => rule.match.test(route)));
    expect(uncovered, `Routes with no tool and no reason. Add a tool in server/mcp/tools.ts, or a rule in MCP_EXCLUDED:\n${uncovered.join("\n")}`).toEqual([]);
  });

  it("has no tool for a route that does not exist", () => {
    const missing = [...toolRoutes].filter(([route]) => !routes.includes(route)).map(([route, name]) => `${name}: ${route}`);
    expect(missing).toEqual([]);
  });

  it("has no exclusion rule that matches nothing, and none that hides a tool", () => {
    for (const rule of MCP_EXCLUDED) {
      expect(routes.some((route) => rule.match.test(route)), `${rule.match} matches no route`).toBe(true);
      const hiding = [...toolRoutes.keys()].filter((route) => rule.match.test(route));
      expect(hiding, `${rule.match} also excludes tools`).toEqual([]);
    }
  });

  it("names tools once, and gives every tool a description and a schema", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of MCP_TOOLS) {
      expect(tool.description.length).toBeGreaterThan(8);
      const schema = inputSchemaFor(tool);
      expect(schema.type).toBe("object");
      for (const param of tool.path.matchAll(/:([A-Za-z]+)/g)) expect(schema.required).toContain(param[1]);
    }
  });

  it("keeps every read a GET and every write behind the contributor role", () => {
    const readOnly = toolsForRole("read_only");
    expect(readOnly.every((tool) => tool.method === "GET")).toBe(true);
    const contributor = toolsForRole("contributor");
    expect(contributor.length).toBe(MCP_TOOLS.length);
    expect(MCP_TOOLS.filter((tool) => tool.method === "GET").length).toBe(readOnly.length);
    expect(MCP_TOOLS.filter((tool) => tool.method !== "GET").every((tool) => !readOnly.includes(tool))).toBe(true);
  });

  it("marks every delete and archive as destructive", () => {
    const loud = MCP_TOOLS.filter((tool) => tool.method === "DELETE" || /(^|_)archive_/.test(tool.name) || tool.name.startsWith("archive_"));
    expect(loud.filter((tool) => !tool.destructive).map((tool) => tool.name).filter((name) => !name.startsWith("unarchive"))).toEqual([]);
  });

  it("leaves out only what means nothing over MCP", () => {
    // Sign-in plumbing, web pages, telemetry and the signed-out invitation sign-up. Everything else is a tool.
    const excluded = routes.filter((route) => !toolRoutes.has(route));
    expect(excluded.length).toBeLessThan(30);
    expect(excluded.join("\n")).not.toMatch(/members|memberships|invitations\/:p\/accept|email-templates|entitlements|mcp-tokens|upload|scrape|DELETE \/api\/(projects|addresses)\/:p$/);
  });

  it("offers the email tools only where their routes exist", () => {
    const emailTools = MCP_TOOLS.filter((tool) => tool.path.startsWith("/api/email-templates")).map((tool) => tool.name).sort();
    expect(emailTools).toHaveLength(4);
    expect(MCP_TOOLS.filter((tool) => tool.selfHostOnly).map((tool) => tool.name).sort()).toEqual(emailTools);
    for (const role of ["read_only", "contributor"] as const) {
      expect(toolsForRole(role, { selfHost: false }).some((tool) => tool.selfHostOnly)).toBe(false);
    }
    // Reading templates is a read; a read-only token on a self-hosted workspace still sees it.
    expect(toolsForRole("read_only", { selfHost: true }).map((tool) => tool.name)).toEqual(expect.arrayContaining(["list_email_templates", "preview_email_template"]));
    expect(toolsForRole("read_only", { selfHost: true }).map((tool) => tool.name)).not.toContain("set_email_template");
    expect(toolsForRole("contributor", { selfHost: true }).length).toBe(MCP_TOOLS.length);
    expect(toolsForRole("contributor", { selfHost: false }).length).toBe(MCP_TOOLS.length - 4);
  });

  it("makes the two permanent deletes ask for confirmation", () => {
    const confirming = MCP_TOOLS.filter((tool) => tool.requireConfirm).map((tool) => tool.name).sort();
    expect(confirming).toEqual(["delete_address", "delete_project"]);
    for (const tool of MCP_TOOLS.filter((entry) => entry.requireConfirm)) {
      const schema = inputSchemaFor(tool);
      expect(schema.required).toContain("confirm");
    }
  });
});
