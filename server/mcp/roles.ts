/**
 * What an MCP token may do, on top of what its owner may do. A request made with a
 * token still runs as its owner through the normal routes, so the owner's own role
 * on each project applies as well; the token can only narrow that, never widen it.
 *
 * - read_only: GET tools only.
 * - contributor: reads plus the write tools, which is what a Collaborator can do in
 *   the app. Nothing about members, invitations, email, billing or tokens is exposed
 *   to either role.
 */
export const MCP_ROLES = ["read_only", "contributor"] as const;
export type McpRole = (typeof MCP_ROLES)[number];

export function isMcpRole(value: unknown): value is McpRole {
  return typeof value === "string" && (MCP_ROLES as readonly string[]).includes(value);
}

export function roleAllowsMethod(role: McpRole, method: string): boolean {
  return role === "contributor" || method === "GET";
}

export const MCP_ROLE_LABELS: Record<McpRole, string> = {
  read_only: "Read only",
  contributor: "Contributor",
};
