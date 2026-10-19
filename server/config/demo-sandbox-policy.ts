import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The rules of the public demo's private copies, kept free of the database so
 * they can be tested on their own. See server/services/demo-sandbox.ts for
 * what creates and removes the copies.
 */

/** A visitor's account id starts with this, which is how a copy is told from the shared demo. */
export const SANDBOX_PREFIX = "dv-";
export const SANDBOX_COOKIE = "rv_demo";
/** How long a copy lives from the moment it is made. The visitor can restart it sooner. */
export const SANDBOX_LIFETIME_MS = 4 * 60 * 60 * 1000;
/**
 * A copy cannot be reset until it is this old. The caps count copies that
 * exist, and a reset replaces one copy with another, so without this a loop
 * of resets would make and delete copies as fast as it could ask.
 */
export const MIN_RESET_AGE_MS = 15_000;
/** Copies alive at once. Past this, new visitors get the shared read-only view instead. */
export const MAX_ACTIVE_SANDBOXES = 150;
/** Copies made per minute, so a crawler loading pages in a loop cannot flood the database. */
export const MAX_CREATED_PER_MINUTE = 12;

export interface SandboxLimits {
  maxActive: number;
  maxPerMinute: number;
  lifetimeMs: number;
}
export const DEFAULT_LIMITS: SandboxLimits = {
  maxActive: MAX_ACTIVE_SANDBOXES,
  maxPerMinute: MAX_CREATED_PER_MINUTE,
  lifetimeMs: SANDBOX_LIFETIME_MS,
};

export function isSandboxUserId(id: string | undefined | null): boolean {
  return typeof id === "string" && id.startsWith(SANDBOX_PREFIX);
}

/**
 * The creation time is in the id itself, fixed-width base 36, so "how many are
 * alive" and "which have expired" are string comparisons on the primary key.
 * That works the same on every database the app runs on and needs no column
 * (and no migration) of its own. Nine characters hold milliseconds to the year
 * 5000-odd.
 */
const TIME_WIDTH = 9;
const timePart = (ms: number) => Math.max(0, Math.floor(ms)).toString(36).padStart(TIME_WIDTH, "0");

export function newSandboxId(now: number, random: string): string {
  return `${SANDBOX_PREFIX}${timePart(now)}-${random}`;
}

/** Ids below this one were made at or before `ms`. */
export function sandboxIdCutoff(ms: number): string {
  return `${SANDBOX_PREFIX}${timePart(ms)}`;
}

export function sandboxCreatedAt(id: string): number | null {
  if (!isSandboxUserId(id)) return null;
  const part = id.slice(SANDBOX_PREFIX.length, SANDBOX_PREFIX.length + TIME_WIDTH);
  const ms = Number.parseInt(part, 36);
  return Number.isFinite(ms) ? ms : null;
}

/** How many ms must pass before this copy may be reset (0: now). */
export function resetWaitMs(id: string, now: number): number {
  const created = sandboxCreatedAt(id);
  if (created === null) return 0;
  return Math.max(0, created + MIN_RESET_AGE_MS - now);
}

export type SandboxDecision = { ok: true } | { ok: false; reason: "capacity" | "rate" };

export function canCreateSandbox(counts: { active: number; createdLastMinute: number }, limits: SandboxLimits = DEFAULT_LIMITS): SandboxDecision {
  if (counts.active >= limits.maxActive) return { ok: false, reason: "capacity" };
  if (counts.createdLastMinute >= limits.maxPerMinute) return { ok: false, reason: "rate" };
  return { ok: true };
}

/** A cookie value proving "this browser owns that copy until then", signed so it cannot be forged. */
export function signSandboxToken(userId: string, expiresAt: number, secret: string): string {
  const body = `${userId}.${Math.floor(expiresAt)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export function verifySandboxToken(token: string | undefined | null, secret: string, now: number): { userId: string; expiresAt: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expPart, signature] = parts;
  if (!isSandboxUserId(userId)) return null;
  const expiresAt = Number(expPart);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  const expected = createHmac("sha256", secret).update(`${userId}.${Math.floor(expiresAt)}`).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { userId, expiresAt };
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
}

export function sandboxCookie(token: string, expiresAt: number, now: number, secure: boolean): string {
  const maxAge = Math.max(0, Math.floor((expiresAt - now) / 1000));
  return `${SANDBOX_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
