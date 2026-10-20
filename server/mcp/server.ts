import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { AuthenticatedUser } from "../auth";
import { dispatchTool, type DispatchContext } from "./dispatch";
import { isSelfHost } from "../config/runtime";
import { roleAllowsMethod, type McpRole } from "./roles";
import { inputSchemaFor, MCP_TOOLS, pathParams } from "./tools";
import { tokenStore } from "./token-store";

/** The tools a token may see: its role's methods, and only routes this deployment actually has. */
export function toolsForRole(role: McpRole, options: { selfHost?: boolean } = { selfHost: isSelfHost }) {
  return MCP_TOOLS.filter((tool) => roleAllowsMethod(role, tool.method) && (!tool.selfHostOnly || options.selfHost));
}

const text = (value: string, isError = false) => ({ isError, content: [{ type: "text" as const, text: value }] });

/**
 * A fresh MCP server for one request. The token's role decides which tools exist at
 * all: a read-only token does not even see the write tools, and could not call them
 * if it guessed their names. Arguments are not validated here beyond their shape:
 * the route behind each tool is the one validator, so there is one set of rules.
 */
export function createMcpServer(options: { role: McpRole; tokenId: string; user: AuthenticatedUser; fetchApp: DispatchContext["fetchApp"]; origin: string }) {
  const server = new Server({ name: "renovote", version: "1.0.0" }, { capabilities: { tools: {} } });
  const tools = toolsForRole(options.role);
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((spec) => ({
      name: spec.name,
      description: spec.description,
      inputSchema: inputSchemaFor(spec),
      annotations: { readOnlyHint: spec.method === "GET", destructiveHint: Boolean(spec.destructive), openWorldHint: false },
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
      const outcome = await dispatchTool(spec, args, { fetchApp: options.fetchApp, origin: options.origin, user: options.user });
      if (spec.method !== "GET") {
        await tokenStore
          .audit({ tokenId: options.tokenId, userId: options.user.id, tool: spec.name, method: outcome.method, path: outcome.path, status: outcome.status })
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
