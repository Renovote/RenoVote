import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BASE_TOOLS, buildManifest, domainOf, PAGE_DOMAINS } from "../../server/mcp/manifest";
import { MCP_TOOLS } from "../../server/mcp/tools";

const file = path.join(fileURLToPath(new URL("../../", import.meta.url)), "docs", "mcp-tool-manifest.json");

describe("MCP tool manifest", () => {
  it("is up to date with the tool definitions (run `bun run scripts/mcp-manifest.ts` if this fails)", () => {
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(buildManifest())));
  });

  it("lists every tool once, with its kind matching its method", () => {
    const { tools } = buildManifest();
    expect(tools.map((tool) => tool.name).sort()).toEqual(MCP_TOOLS.map((tool) => tool.name).sort());
    for (const tool of tools) expect(tool.kind).toBe(tool.method === "GET" ? "read" : "write");
  });

  it("gives every tool a domain a page list can use, and every page list real domains", () => {
    const { tools, byDomain } = buildManifest();
    const domains = new Set(tools.map((tool) => tool.domain));
    for (const [page, list] of Object.entries(PAGE_DOMAINS)) for (const domain of list) expect(domains.has(domain), `${page}: ${domain}`).toBe(true);
    expect(Object.keys(byDomain).length).toBeGreaterThan(10);
    for (const name of BASE_TOOLS) expect(tools.some((tool) => tool.name === name), name).toBe(true);
  });

  it("files tools under the part of the app they belong to", () => {
    const domain = (name: string) => buildManifest().tools.find((tool) => tool.name === name)!.domain;
    expect(domain("list_project_task_photos")).toBe("tasks");
    expect(domain("upload_vendor_logo")).toBe("vendors");
    expect(domain("upload_floorplan")).toBe("floorplan");
    expect(domain("upload_showcase_video")).toBe("showcase");
    expect(domain("get_changes_summary")).toBe("showcase");
    expect(domain("invite_to_project")).toBe("people");
    expect(domain("create_mcp_token")).toBe("tokens");
  });

  it("keeps what the help chat is sent within a token budget, in total and per tool", () => {
    const commercial = buildManifest().tools.filter((tool) => !tool.selfHostOnly);
    expect(commercial.length).toBe(188);
    const total = commercial.reduce((sum, tool) => sum + tool.approxTokens, 0);
    expect(total, "total definition tokens for the commercial tools").toBeLessThanOrEqual(12_000);
    for (const tool of commercial) expect(tool.approxTokens, tool.name).toBeLessThanOrEqual(250);
  });

  it("gives every tool an area, and never files an unrecognised route under projects", () => {
    for (const tool of MCP_TOOLS) expect(domainOf(tool).length, tool.name).toBeGreaterThan(0);
    const fake = (path: string) => ({ name: "x", description: "x", method: "GET" as const, path });
    expect(domainOf(fake("/api/warranties/:warrantyId"))).toBe("warranties");
    expect(domainOf(fake("/api/warranties"))).toBe("warranties");
    expect(domainOf(fake("/api/projects/:projectId/warranties"))).toBe("warranties");
    expect(domainOf(fake("/api/projects/:projectId/permits/:permitId/files"))).toBe("permits");
    // The project's own routes stay in projects.
    expect(domainOf(fake("/api/projects/:projectId"))).toBe("projects");
    expect(domainOf(fake("/api/projects"))).toBe("projects");
    expect(domainOf(fake("/api/projects/:projectId/archive"))).toBe("projects");
    // Only what is really about a project is in "projects".
    const inProjects = MCP_TOOLS.filter((tool) => domainOf(tool) === "projects").map((tool) => tool.path);
    for (const path of inProjects) expect(path, path).toMatch(/^\/api\/projects(\/:projectId)?(\/(archive|unarchive|set-default|media))?$/);
  });

  it("lets a chat archive and restore things but never delete them for good", () => {
    const { tools } = buildManifest();
    const profile = (name: string) => tools.find((tool) => tool.name === name)!.suggestedHelpProfile;
    for (const name of ["delete_task", "delete_idea", "delete_phase", "delete_vendor", "delete_category", "delete_cost_item", "delete_task_cost", "delete_task_photo", "delete_featured_item", "delete_floorplan_room", "delete_floorplan_asset", "delete_decision", "remove_decision_slot", "withdraw_room_use_proposal", "delete_draft_snapshot", "cleanup_showcase_videos"]) {
      expect(profile(name), name).toBe("denied");
      expect(tools.find((tool) => tool.name === name)!.helpProfileReason).toMatch(/Deletes for good/);
    }
    for (const name of ["archive_task", "archive_idea", "archive_phase", "archive_project", "archive_address", "rollback_to_version"]) expect(profile(name), name).toBe("write-twice");
    for (const name of ["unarchive_task", "unarchive_idea", "unarchive_phase", "unarchive_project", "unarchive_address"]) expect(profile(name), name).toBe("write");
    // Taking back a link, a score or a setting is easily put back.
    for (const name of ["clear_idea_score", "unlink_task_room", "clear_task_visibility_override", "detach_promotion"]) expect(profile(name), name).toBe("write-twice");
    // No DELETE route is left in a chat's hands except those.
    const leftover = tools.filter((tool) => tool.method === "DELETE" && !tool.selfHostOnly && tool.suggestedHelpProfile !== "denied").map((tool) => tool.name).sort();
    expect(leftover).toEqual(["clear_idea_score", "clear_idea_visibility_override", "clear_phase_visibility_override", "clear_task_visibility_override", "detach_decision_promotion", "detach_promotion", "unlink_task_room"]);
  });

  it("keeps a chat away from credentials, access, email, uploads, scraping and permanent deletes", () => {
    const { tools } = buildManifest();
    const denied = new Set(tools.filter((tool) => tool.suggestedHelpProfile === "denied").map((tool) => tool.name));
    for (const name of ["create_mcp_token", "revoke_mcp_token", "list_mcp_tokens", "invite_to_project", "invite_to_address", "set_project_member_role", "remove_project_member", "set_email_template", "scrape_url", "upload_vendor_logo", "upload_project_media", "delete_project", "delete_address", "delete_phase", "delete_task", "delete_idea", "update_me"]) {
      expect(denied.has(name), name).toBe(true);
    }
    // Archiving is the way to remove something from a chat, and it can be undone.
    for (const name of ["list_projects", "list_ideas", "get_budget_summary", "create_idea", "update_task", "archive_phase", "unarchive_phase", "archive_task", "unarchive_task", "archive_idea", "unarchive_idea", "archive_project", "unarchive_project"]) expect(denied.has(name), name).toBe(false);
    for (const tool of tools.filter((entry) => entry.suggestedHelpProfile === "denied")) expect(tool.helpProfileReason, tool.name).toBeTruthy();
    // A read is never given more than "read", and a destructive write always needs the second confirmation.
    for (const tool of tools.filter((entry) => entry.kind === "read")) expect(["read", "denied"]).toContain(tool.suggestedHelpProfile);
    for (const tool of tools.filter((entry) => entry.destructive && entry.kind === "write" && entry.suggestedHelpProfile !== "denied")) expect(tool.suggestedHelpProfile, tool.name).toBe("write-twice");
  });
});
