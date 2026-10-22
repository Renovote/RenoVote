import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { AuthenticatedUser } from "../auth";
import { dispatchTool, type DispatchContext } from "./dispatch";
import { isSelfHost } from "../config/runtime";
import { roleAllowsMethod, type McpRole } from "./roles";
import { domainOf, helpProfileOf } from "./manifest";
import { inputSchemaFor, MCP_TOOLS, pathParams, type McpToolSpec } from "./tools";
import { tokenStore } from "./token-store";

/** The tools a token may see: its role's methods, and only routes this deployment actually has. */
export function toolsForRole(role: McpRole, options: { selfHost?: boolean } = { selfHost: isSelfHost }) {
  return MCP_TOOLS.filter((tool) => roleAllowsMethod(role, tool.method) && (!tool.selfHostOnly || options.selfHost));
}

/**
 * What the help chat may use, whatever it asks for: the manifest's help profile. A read-only
 * delegation gets the reads; a contributor one also gets the writes; the denied tools (credentials,
 * people and invitations, email, profile and plan changes, uploads, URL scraping, whole-project and
 * address deletion) are never offered, so a leaked signing secret still cannot reach them.
 */
export function toolsForDelegation(role: McpRole): McpToolSpec[] {
  return MCP_TOOLS.filter((tool) => {
    if (tool.selfHostOnly) return false;
    const { profile } = helpProfileOf(tool);
    if (profile === "denied") return false;
    return profile === "read" || role === "contributor";
  });
}

const text = (value: string, isError = false) => ({ isError, content: [{ type: "text" as const, text: value }] });

/**
 * A fresh MCP server for one request. The token's role decides which tools exist at
 * all: a read-only token does not even see the write tools, and could not call them
 * if it guessed their names. Arguments are not validated here beyond their shape:
 * the route behind each tool is the one validator, so there is one set of rules.
 */
export function createMcpServer(options: {
  role: McpRole;
  /** The API token making the call; null for the help chat. */
  tokenId: string | null;
  user: AuthenticatedUser;
  fetchApp: DispatchContext["fetchApp"];
  origin: string;
  /** Overrides the tools for the role, for callers with a narrower set. */
  tools?: McpToolSpec[];
  source?: "token" | "help-chat";
}) {
  const server = new Server({ name: "renovote", version: "1.0.0" }, { capabilities: { tools: {} } });
  const tools = options.tools ?? toolsForRole(options.role);
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  // The help chat pays for every definition on every turn, so it is sent the compact schemas; any other
  // client gets the complete ones. `_meta.area` says which part of the app a tool is in, for clients that
  // group tools (the control plane builds its on-demand groups from it).
  const compact = options.source === "help-chat";
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((spec) => ({
      name: spec.name,
      description: spec.description,
      inputSchema: inputSchemaFor(spec, { compact }),
      annotations: { readOnlyHint: spec.method === "GET", destructiveHint: Boolean(spec.destructive), openWorldHint: false },
      _meta: { area: domainOf(spec) },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const spec = byName.get(request.params.name);
    if (!spec) return text(`Unknown tool: ${request.params.name}`, true);
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    const missing = pathParams(spec.path).filter((name) => typeof args[name] !== "string" || !args[name]);
    if (missing.length) return text(`Missing: ${missing.join(", ")}`, true);
    if (spec.requireConfirm && args.confirm !== true) {
      return text(`${spec.name} is permanent and cannot be undone. Ask the person to confirm, then call it again with confirm: true.`, true);
    }
    if (args.body !== undefined && (typeof args.body !== "object" || args.body === null || Array.isArray(args.body))) return text("`body` must be an object", true);
    try {
      const outcome = await dispatchTool(spec, args, { fetchApp: options.fetchApp, origin: options.origin, user: options.user, source: options.source });
      if (spec.method !== "GET") {
        await tokenStore
          .audit({ tokenId: options.tokenId, userId: options.user.id, tool: spec.name, method: outcome.method, path: outcome.path, status: outcome.status, source: options.source ?? "token" })
          .catch((error) => console.error("[mcp] audit write failed:", error));
      }
      return text(JSON.stringify(outcome.result), !outcome.ok);
    } catch (error) {
      console.error("[mcp] tool failed:", spec.name, error);
      return text("That tool failed. Check the arguments and try again.", true);
    }
  });

  return server;
}
