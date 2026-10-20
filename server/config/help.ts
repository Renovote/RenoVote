// Settings for the in-app Help panel, which the RenoVote control plane serves in an
// iframe (see its docs-contract/help-embed.md). Kept free of other imports so it can be
// unit tested without loading the rest of the runtime config.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The origin of HELP_URL, or null when it is not usable: https (http only for localhost,
 * for development), no credentials, no path beyond "/", no query or fragment.
 */
export function resolveHelpOrigin(value: string | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const secure = url.protocol === "https:";
  const localDevelopment = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (!secure && !localDevelopment) return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  return url.origin;
}

export interface HelpConfig {
  enabled: boolean;
  /** Origin of the control plane that serves the panel; null when help is off. */
  url: string | null;
  /** Signing key for the token route. Not enumerable, so it never shows up in a log or a JSON dump. */
  readonly tenantKey: string | null;
}

/**
 * Help is on only for commercial deployments with both a valid HELP_URL and a
 * HELP_TENANT_KEY. Anything else leaves it off, so a selfhost instance exposes nothing.
 */
export function resolveHelpConfig(input: {
  deploymentMode: "commercial" | "selfhost";
  helpUrl: string | undefined;
  tenantKey: string | undefined;
}): HelpConfig {
  const origin = input.deploymentMode === "commercial" ? resolveHelpOrigin(input.helpUrl) : null;
  const enabled = origin !== null && Boolean(input.tenantKey);
  const config = { enabled, url: enabled ? origin : null } as HelpConfig;
  Object.defineProperty(config, "tenantKey", {
    value: enabled ? input.tenantKey ?? null : null,
    enumerable: false,
  });
  return config;
}

export interface HelpMcpConfig {
  /** Whether this workspace accepts the help chat's signed requests on /mcp. */
  enabled: boolean;
  /** This workspace's id as the control plane knows it (OAUTH_TENANT_ID). */
  tenantId: string | null;
  /** The public origins a delegation may name as its audience: BASE_URL's, plus any HELP_MCP_AUDIENCES. */
  audiences: string[];
  /** Verification key for delegations. Not enumerable, so it never shows up in a log or a JSON dump. */
  readonly tenantKey: string | null;
}

/** An https origin (http only for localhost), or null. */
function originOf(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const secure = url.protocol === "https:";
    const local = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
    return secure || local ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * The help chat reaches /mcp with a request the control plane signs (server/mcp/delegation.ts). That is on
 * only for commercial deployments that were given HELP_MCP_TENANT_KEY and know their own tenant id, so
 * a self-hosted workspace, or one without the key, refuses it outright.
 */
export function resolveHelpMcpConfig(input: {
  deploymentMode: "commercial" | "selfhost";
  tenantKey: string | undefined;
  tenantId: string | undefined;
  baseUrl: string | undefined;
  extraAudiences?: string | undefined;
}): HelpMcpConfig {
  const audiences = [input.baseUrl, ...(input.extraAudiences ?? "").split(",")]
    .map((value) => (value ? originOf(value) : null))
    .filter((origin, index, all): origin is string => origin !== null && all.indexOf(origin) === index);
  const enabled = input.deploymentMode === "commercial" && Boolean(input.tenantKey) && Boolean(input.tenantId) && audiences.length > 0;
  const config = { enabled, tenantId: enabled ? input.tenantId ?? null : null, audiences: enabled ? audiences : [] } as HelpMcpConfig;
  Object.defineProperty(config, "tenantKey", { value: enabled ? input.tenantKey ?? null : null, enumerable: false });
  return config;
}
