import type { McpToken } from "@database/schema";
import { isMcpRole, type McpRole } from "./roles";
import { tokenStore } from "./token-store";

export const TOKEN_PREFIX = "rvmcp_";
export const MAX_ACTIVE_TOKENS_PER_USER = 10;
export const DEFAULT_TOKEN_DAYS = 90;
export const MAX_TOKEN_DAYS = 365;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** SHA-256 as hex. Web Crypto, so it behaves the same on Node and on a Worker. */
export async function hashToken(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** What the owner sees in the list: never the hash, never the secret. */
export function publicToken(token: McpToken) {
  return {
    id: token.id,
    name: token.name,
    role: token.role,
    prefix: token.tokenPrefix,
    createdAt: token.createdAt,
    expiresAt: token.expiresAt,
    lastUsedAt: token.lastUsedAt,
    revokedAt: token.revokedAt,
  };
}

export class TokenLimitError extends Error {}

export async function createToken(input: { userId: string; name: string; role: McpRole; expiresInDays: number | null }) {
  const active = (await tokenStore.listForUser(input.userId)).filter((token) => !token.revokedAt && !isExpired(token));
  if (active.length >= MAX_ACTIVE_TOKENS_PER_USER) {
    throw new TokenLimitError(`You can have up to ${MAX_ACTIVE_TOKENS_PER_USER} active tokens. Revoke one first.`);
  }
  const secret = `${TOKEN_PREFIX}${toBase64Url(crypto.getRandomValues(new Uint8Array(32)))}`;
  const expiresAt = input.expiresInDays === null ? null : new Date(Date.now() + input.expiresInDays * 86_400_000);
  const row = await tokenStore.insert({
    userId: input.userId,
    name: input.name,
    role: input.role,
    tokenHash: await hashToken(secret),
    tokenPrefix: secret.slice(0, TOKEN_PREFIX.length + 4),
    expiresAt,
  });
  // The secret leaves the server exactly once, in this return value.
  return { token: publicToken(row), secret };
}

function isExpired(token: McpToken, now = Date.now()): boolean {
  return Boolean(token.expiresAt) && new Date(token.expiresAt as unknown as string).getTime() <= now;
}

export type TokenAuthResult =
  | { ok: true; token: McpToken; role: McpRole }
  | { ok: false; reason: "missing" | "invalid" | "revoked" | "expired" };

/** Resolves an `Authorization: Bearer ...` header to a live token. */
export async function authenticateToken(authorization: string | undefined | null): Promise<TokenAuthResult> {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (!match) return { ok: false, reason: "missing" };
  const secret = match[1];
  if (!secret.startsWith(TOKEN_PREFIX)) return { ok: false, reason: "invalid" };
  const token = await tokenStore.findByHash(await hashToken(secret));
  if (!token) return { ok: false, reason: "invalid" };
  if (token.revokedAt) return { ok: false, reason: "revoked" };
  if (isExpired(token)) return { ok: false, reason: "expired" };
  if (!isMcpRole(token.role)) return { ok: false, reason: "invalid" };
  return { ok: true, token, role: token.role };
}
