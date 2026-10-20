import { runtimeConfig } from "../config/runtime";
import type { McpRole } from "./roles";

/**
 * The help chat's way into /mcp: a request signed by the RenoVote control plane, naming one user of
 * this workspace, so the workspace can act as that user without any bearer token existing anywhere.
 * Header: `Authorization: RVHelp <payload>.<signature>`. The contract is the control plane's
 * docs-contract/help-chat-mcp.md; its src/lib/help-delegation.ts is the reference, and
 * tests/server/mcp-delegation.spec.ts holds this to a vector that file produced.
 *
 * The signature is HMAC-SHA256 over "rv-mcp-delegation.v1." + base64url(payload), keyed with
 * HELP_MCP_TENANT_KEY (a different key and context from the help token's, so one can never pass for
 * the other). Web Crypto only, so it runs unchanged on Workers and Node.
 */

export const DELEGATION_SCHEME = "RVHelp";
const CONTEXT = "rv-mcp-delegation.v1.";
const MAX_DELEGATION_SECONDS = 60;
const CLOCK_SKEW_SECONDS = 5;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export interface DelegationPayload {
  v: 1;
  typ: "mcp-delegation";
  tid: string;
  uid: string;
  aud: string;
  role: McpRole;
  bh: string;
  jti: string;
  iat: number;
  exp: number;
}

/** `signed` says whether the signature was valid: only then is it safe to say why a request failed. */
export type DelegationCheck = { ok: true; payload: DelegationPayload } | { ok: false; reason: string; signed: boolean };

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

/** base64url SHA-256 of the exact bytes of a request body. */
export async function bodyHash(body: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes = typeof body === "string" ? encoder.encode(body) : body;
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource)));
}

function readPayload(body: string): DelegationPayload | null {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const p = value as Record<string, unknown>;
  const text = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
  const whole = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
  if (p.v !== 1 || p.typ !== "mcp-delegation") return null;
  if (!text(p.tid, 128) || !text(p.uid, 128) || !text(p.aud, 255) || !text(p.bh, 64) || !text(p.jti, 128)) return null;
  if (p.role !== "read_only" && p.role !== "contributor") return null;
  if (!whole(p.iat) || !whole(p.exp)) return null;
  return { v: 1, typ: "mcp-delegation", tid: p.tid, uid: p.uid, aud: p.aud, role: p.role, bh: p.bh, jti: p.jti, iat: p.iat, exp: p.exp };
}

/** Whether a header is one of ours at all, so the route knows which way to authenticate. */
export function isDelegationHeader(header: string | undefined | null): boolean {
  return typeof header === "string" && header.startsWith(`${DELEGATION_SCHEME} `);
}

/**
 * Checks a header in the order the contract gives: scheme, signature, then the claims that bind it to
 * this workspace, this address, this body and this moment.
 */
export async function verifyDelegation(
  header: unknown,
  options: { key: string; tenantId: string; audiences: string[]; body: ArrayBuffer | Uint8Array | string; now?: Date },
): Promise<DelegationCheck> {
  const fail = (reason: string, signed = false): DelegationCheck => ({ ok: false, reason, signed });
  if (typeof header !== "string" || header.length > 2000) return fail("malformed");
  const [scheme, rest, ...extra] = header.split(" ");
  if (scheme !== DELEGATION_SCHEME || !rest || extra.length) return fail("malformed");
  const parts = rest.split(".");
  if (parts.length !== 2 || !BASE64URL.test(parts[0]) || !BASE64URL.test(parts[1])) return fail("malformed");

  let valid = false;
  try {
    const key = await crypto.subtle.importKey("raw", encoder.encode(options.key), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    // verify() compares in constant time.
    valid = await crypto.subtle.verify("HMAC", key, fromBase64Url(parts[1]) as BufferSource, encoder.encode(CONTEXT + parts[0]));
  } catch {
    valid = false;
  }
  if (!valid) return fail("bad-signature");

  const payload = readPayload(parts[0]);
  if (!payload) return fail("malformed", true);
  if (payload.tid !== options.tenantId) return fail("wrong-tenant", true);
  if (!options.audiences.includes(payload.aud)) return fail("wrong-audience", true);
  if (payload.bh !== (await bodyHash(options.body))) return fail("wrong-body", true);

  const now = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (payload.exp <= now) return fail("expired", true);
  if (payload.iat > now + CLOCK_SKEW_SECONDS) return fail("from-the-future", true);
  if (payload.exp - payload.iat > MAX_DELEGATION_SECONDS) return fail("too-long-lived", true);
  return { ok: true, payload };
}

/** This workspace's settings for it, or null when it is not accepting delegations. */
export function delegationSettings(): { key: string; tenantId: string; audiences: string[] } | null {
  const config = runtimeConfig.helpMcp;
  if (!config.enabled || !config.tenantKey || !config.tenantId) return null;
  return { key: config.tenantKey, tenantId: config.tenantId, audiences: config.audiences };
}
