import { inputSchemaFor, MCP_TOOLS, pathParams, type McpToolSpec } from "./tools";

/**
 * A machine-readable list of every MCP tool, built from the same definitions the
 * server uses, for anything that has to choose a subset (the help chat's per-page
 * lists). It is checked in as docs/mcp-tool-manifest.json and a test fails when the
 * two differ, so a list built from the file cannot go stale. Regenerate with:
 *   bun run scripts/mcp-manifest.ts
 */

export type ToolDomain =
  | "projects" | "addresses" | "phases" | "tasks" | "ideas" | "categories" | "vendors" | "budget" | "purchases"
  | "floorplan" | "decisions" | "showcase" | "people" | "email" | "plan" | "tokens" | "account" | "links";

/** The first part of a route that names a thing: /api/warranties/:id gives "warranties". */
function firstSegment(path: string): string {
  const segments = path.split("/").filter((segment) => segment && segment !== "api" && !segment.startsWith(":"));
  // A route nested under a project belongs to what it adds (/api/projects/:projectId/warranties), not to "projects".
  return (segments[0] === "projects" && segments[1]) || segments[0] || "other";
}

/**
 * Which part of the app a tool belongs to, from its route: one of the known domains, or, for a route
 * none of the rules below recognises, its own first path segment. It is also the tool's `area` in
 * tools/list, which the control plane builds its on-demand tool groups from, so a new endpoint lands
 * in a group of its own with no change anywhere else.
 */
export function domainOf(spec: McpToolSpec): ToolDomain | (string & {}) {
  const p = spec.path;
  if (/\/(members|memberships|invitations)/.test(p)) return "people";
  if (p.startsWith("/api/email-templates")) return "email";
  if (p.startsWith("/api/entitlements")) return "plan";
  if (p.startsWith("/api/mcp-tokens")) return "tokens";
  if (p.startsWith("/api/auth/user")) return "account";
  if (p === "/api/scrape-url") return "links";
  if (/^\/api\/(showcase|public)/.test(p) || /visibility|published-versions|\/publish$|\/snapshot|draft-snapshots|\/rollback\/|changes-summary|\/videos/.test(p)) return "showcase";
  if (/^\/api\/(decisions|promotions)/.test(p) || /\/decisions$|room-uses|use-decision/.test(p)) return "decisions";
  if (/floorplan/.test(p)) return "floorplan";
  if (/budget-|\/cost-items|^\/api\/cost-items/.test(p)) return "budget";
  if (/\/purchases/.test(p)) return "purchases";
  if (/\/vendors|^\/api\/vendors/.test(p)) return "vendors";
  if (/categories/.test(p)) return "categories";
  if (/^\/api\/(ideas|featured-items)|\/ideas|verified-ideas|featured-items/.test(p)) return "ideas";
  if (/^\/api\/(tasks|task-costs|task-photos|task-rooms)|\/tasks$|\/rooms$|\/costs$|task-photos/.test(p)) return "tasks";
  if (/^\/api\/phases|\/phases$/.test(p)) return "phases";
  if (/^\/api\/addresses/.test(p)) return "addresses";
  if (/^\/api\/projects(\/:projectId)?(\/(archive|unarchive|set-default|media))?$/.test(p)) return "projects";
  return firstSegment(p);
}

/** Sensitive things a tool can do, for anyone deciding what a chat may reach. */
export function risksOf(spec: McpToolSpec): string[] {
  const risks: string[] = [];
  const domain = domainOf(spec);
  if (domain === "people") risks.push("people");
  if (domain === "email") risks.push("sends-or-edits-email");
  if (domain === "tokens") risks.push("credentials");
  if (domain === "plan") risks.push("billing");
  if (domain === "account") risks.push("account");
  if (spec.name === "invite_to_project" || spec.name === "invite_to_address" || spec.name.startsWith("resend_")) risks.push("sends-email");
  if (spec.upload) risks.push("upload");
  if (spec.name === "scrape_url") risks.push("fetches-web-address");
  if (spec.requireConfirm) risks.push("permanent-delete");
  else if (spec.destructive) risks.push("destructive");
  if (spec.name === "publish_project" || spec.name === "rollback_to_version" || spec.name === "set_project_visibility") risks.push("public-facing");
  if (domain === "showcase" && spec.method === "GET" && spec.path.startsWith("/api/showcase")) risks.push("public-view");
  return risks;
}

/**
 * A suggested ceiling for an AI chat, to be enforced by the tenant for delegated calls
 * whatever the caller asks for: "read", "write", "write-twice" (destructive but undoable: archive,
 * a rollback, removing a link or a setting) or "denied". Anything that deletes for good is "denied":
 * the chat can archive, and the person deletes in the app.
 */
export type HelpProfile = "read" | "write" | "write-twice" | "denied";

export function helpProfileOf(spec: McpToolSpec): { profile: HelpProfile; reason?: string } {
  const domain = domainOf(spec);
  if (domain === "tokens") return { profile: "denied", reason: "A chat must never read or mint credentials" };
  if (domain === "people" && spec.method !== "GET") return { profile: "denied", reason: "Changes who has access, and invitations send email" };
  if (domain === "email" && spec.method !== "GET") return { profile: "denied", reason: "Edits what the app sends in the user's name" };
  if (domain === "account" && spec.method !== "GET") return { profile: "denied", reason: "Profile changes are for the user to make" };
  if (domain === "plan" && spec.method !== "GET") return { profile: "denied", reason: "Plan notices are for the user to dismiss" };
  if (spec.upload) return { profile: "denied", reason: "Files do not belong in a chat message" };
  if (spec.name === "scrape_url") return { profile: "denied", reason: "Makes the server fetch an address the user or a document supplied" };
  if (spec.requireConfirm) return { profile: "denied", reason: "Permanent deletion of a whole project or address: the app only" };
  if (removesForGood(spec)) return { profile: "denied", reason: "Deletes for good: the app only. Archiving is the reversible choice" };
  if (spec.method === "GET") return { profile: "read" };
  if (spec.destructive) return { profile: "write-twice" };
  return { profile: "write" };
}

/** Removals that only undo a link, a score or a setting, and are put back in one step. */
const EASILY_UNDONE_REMOVALS = new Set([
  "clear_idea_score",
  "clear_phase_visibility_override",
  "clear_task_visibility_override",
  "clear_idea_visibility_override",
  "unlink_task_room",
  "detach_decision_promotion",
  "detach_promotion",
]);

/** A tool that deletes content with no way back: every DELETE route except the easily undone ones, and the video cleanup. */
export function removesForGood(spec: McpToolSpec): boolean {
  if (spec.name === "cleanup_showcase_videos") return true;
  return spec.method === "DELETE" && !EASILY_UNDONE_REMOVALS.has(spec.name);
}

function bodyFields(spec: McpToolSpec): { names: string[]; requiredNames: string[] } {
  const body = (inputSchemaFor(spec).properties.body ?? {}) as { properties?: Record<string, unknown>; required?: string[] };
  return { names: Object.keys(body.properties ?? {}), requiredNames: body.required ?? [] };
}

/** Pages of the app and the domains that belong to each (a suggestion for per-page tool lists). */
export const PAGE_DOMAINS: Record<string, ToolDomain[]> = {
  "/projects": ["projects", "phases", "addresses"],
  "/tasks": ["tasks", "phases", "floorplan"],
  "/ideas": ["ideas", "categories", "vendors", "floorplan"],
  "/decisions": ["decisions", "ideas", "floorplan"],
  "/budget": ["budget", "tasks", "phases", "vendors", "purchases"],
  "/purchases": ["purchases", "ideas", "vendors"],
  "/vendors": ["vendors", "budget"],
  "/floorplan": ["floorplan", "tasks", "decisions"],
  "/showcase": ["showcase", "projects"],
};

/** Tools worth offering on every page. */
export const BASE_TOOLS = ["list_projects", "get_project", "get_me", "list_phases"];

export function buildManifest() {
  const tools = MCP_TOOLS.map((spec) => {
    const schema = inputSchemaFor(spec, { compact: true });
    const fields = bodyFields(spec);
    const definition = JSON.stringify({ name: spec.name, description: spec.description, inputSchema: schema });
    const standard = JSON.stringify({ name: spec.name, description: spec.description, inputSchema: inputSchemaFor(spec) });
    const help = helpProfileOf(spec);
    return {
      name: spec.name,
      kind: spec.method === "GET" ? "read" : "write",
      method: spec.method,
      path: spec.path,
      domain: domainOf(spec),
      pathParams: pathParams(spec.path),
      bodyFields: fields.names,
      requiredBodyFields: fields.requiredNames,
      destructive: Boolean(spec.destructive),
      requiresConfirm: Boolean(spec.requireConfirm),
      upload: Boolean(spec.upload),
      selfHostOnly: Boolean(spec.selfHostOnly),
      risks: risksOf(spec),
      descriptionChars: spec.description.length,
      schemaChars: JSON.stringify(schema).length,
      approxTokens: Math.ceil(definition.length / 4),
      standardApproxTokens: Math.ceil(standard.length / 4),
      suggestedHelpProfile: help.profile,
      ...(help.reason ? { helpProfileReason: help.reason } : {}),
    };
  });

  const commercial = tools.filter((tool) => !tool.selfHostOnly);
  const sum = (list: typeof tools) => list.reduce((total, tool) => total + tool.approxTokens, 0);
  const byDomain: Record<string, { tools: number; reads: number; writes: number; approxTokens: number }> = {};
  for (const tool of commercial) {
    const entry = (byDomain[tool.domain] ??= { tools: 0, reads: 0, writes: 0, approxTokens: 0 });
    entry.tools += 1;
    entry[tool.kind === "read" ? "reads" : "writes"] += 1;
    entry.approxTokens += tool.approxTokens;
  }
  return {
    about: "Every MCP tool the RenoVote tenant app offers. Generated from server/mcp/tools.ts; do not edit by hand (bun run scripts/mcp-manifest.ts).",
    counts: {
      total: tools.length,
      commercial: commercial.length,
      selfHostOnly: tools.length - commercial.length,
      commercialReads: commercial.filter((tool) => tool.kind === "read").length,
      commercialWrites: commercial.filter((tool) => tool.kind === "write").length,
      commercialApproxTokens: sum(commercial),
      commercialStandardApproxTokens: commercial.reduce((total, tool) => total + tool.standardApproxTokens, 0),
      suggestedHelpProfile: Object.fromEntries(
        (["read", "write", "write-twice", "denied"] as const).map((profile) => [profile, commercial.filter((tool) => tool.suggestedHelpProfile === profile).length]),
      ),
    },
    byDomain,
    baseTools: BASE_TOOLS,
    pageDomains: PAGE_DOMAINS,
    notes: [
      "approxTokens is characters / 4 of the tool's name, description and compact input schema, which is what the help chat is sent in tools/list; standardApproxTokens is the same for the complete schema every other client gets.",
      "domain is also the tool's area in tools/list (_meta.area). A route no rule recognises gets its own first path segment as its domain, never 'projects'.",
      "selfHostOnly tools are not offered on commercial tenants.",
      "suggestedHelpProfile is a proposal for what an AI chat should be limited to; it is not enforced until the tenant adds a delegation profile.",
      "A tool whose domain is not on a page's list can still be needed (for example list_ideas on a decision); add by name.",
    ],
    tools,
  };
}
