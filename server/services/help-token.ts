// Mints the short-lived token that lets the RenoVote control plane trust who a help
// message came from (docs-contract/help-embed.md, "The token"). Format:
//   base64url(payloadJson) + "." + base64url(HMAC-SHA256(base64url(payloadJson), key))
// Uses Web Crypto only, so it runs unchanged on Workers, Bun and Node.

export const HELP_TOKEN_VERSION = 1;
export const HELP_TOKEN_TTL_SECONDS = 600;

export interface HelpTokenInput {
  /** HELP_TENANT_KEY. */
  key: string;
  /** OAUTH_TENANT_ID. */
  tenantId: string;
  userId: string;
  email: string;
  name?: string | null;
  /** PLAN_TIER. */
  plan: string;
  /** Clock in milliseconds; injectable for tests. */
  now?: () => number;
  ttlSeconds?: number;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function mintHelpToken(input: HelpTokenInput): Promise<string> {
  const ttl = Math.min(input.ttlSeconds ?? HELP_TOKEN_TTL_SECONDS, HELP_TOKEN_TTL_SECONDS);
  const iat = Math.floor((input.now ?? Date.now)() / 1000);
  // Key order is part of the contract's test vector.
  const payload = {
    v: HELP_TOKEN_VERSION,
    tid: input.tenantId,
    uid: input.userId,
    email: input.email,
    ...(input.name ? { name: input.name } : {}),
    plan: input.plan,
    iat,
    exp: iat + ttl,
  };
  const encoder = new TextEncoder();
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", encoder.encode(input.key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}
