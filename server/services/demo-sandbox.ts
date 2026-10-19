import { randomUUID } from "node:crypto";
import { and, inArray, like, lt, gt, sql, type SQL } from "drizzle-orm";
import { users } from "@database/schema";
import { db } from "../db";
import { seedDemoSandbox } from "../../sql/demo-sandbox-seed";
import {
  DEFAULT_LIMITS,
  SANDBOX_PREFIX,
  canCreateSandbox,
  newSandboxId,
  sandboxIdCutoff,
  signSandboxToken,
  type SandboxLimits,
} from "../config/demo-sandbox-policy";

/**
 * The public demo's private copies: what makes one, finds how many are alive,
 * and removes the ones that have run out. The rules they follow (lifetime,
 * caps, how an id carries its age) are in server/config/demo-sandbox-policy.ts.
 *
 * A copy is a user and everything under them. Deleting the user is the whole
 * cleanup, because every table below it cascades.
 */

const SANDBOX_LIKE = `${SANDBOX_PREFIX}%`;

/** Signs the visitor's cookie. The same secret the workspace's own sessions use. */
export function demoSecret(): string {
  const secret = process.env.AUTH_JWT_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_JWT_SECRET is not set.");
  return "dev-secret-change-me";
}

function collaboratorId(): string {
  return process.env.SEED_COLLABORATOR_ID ?? "demo-collaborator";
}

async function countWhere(...conditions: (SQL | undefined)[]): Promise<number> {
  const [row] = await (db as any)
    .select({ n: sql<number>`count(*)` })
    .from(users)
    .where(and(...conditions));
  return Number(row?.n ?? 0);
}

export async function countSandboxes(now: number, limits: SandboxLimits = DEFAULT_LIMITS): Promise<{ active: number; createdLastMinute: number }> {
  const alive = and(like(users.id, SANDBOX_LIKE), gt(users.id, sandboxIdCutoff(now - limits.lifetimeMs)));
  return {
    active: await countWhere(alive),
    createdLastMinute: await countWhere(like(users.id, SANDBOX_LIKE), gt(users.id, sandboxIdCutoff(now - 60_000))),
  };
}

/** Deletes copies past their lifetime, a few at a time so it never holds up the request that triggered it. */
export async function purgeExpiredSandboxes(now: number, options: { limit?: number; limits?: SandboxLimits } = {}): Promise<number> {
  const { limit = 5, limits = DEFAULT_LIMITS } = options;
  const expired: { id: string }[] = await (db as any)
    .select({ id: users.id })
    .from(users)
    .where(and(like(users.id, SANDBOX_LIKE), lt(users.id, sandboxIdCutoff(now - limits.lifetimeMs))))
    .limit(limit);
  if (!expired.length) return 0;
  await (db as any).delete(users).where(inArray(users.id, expired.map((row) => row.id)));
  return expired.length;
}

/** Removes one visitor's copy. Refuses anything that is not a copy, so it can never reach a real account. */
export async function deleteSandbox(userId: string): Promise<boolean> {
  if (!userId.startsWith(SANDBOX_PREFIX)) return false;
  await (db as any).delete(users).where(and(like(users.id, SANDBOX_LIKE), inArray(users.id, [userId])));
  return true;
}

export type CreatedSandbox =
  | { ok: true; userId: string; expiresAt: number; token: string }
  | { ok: false; reason: "capacity" | "rate" };

export async function createSandbox(now: number = Date.now(), limits: SandboxLimits = DEFAULT_LIMITS): Promise<CreatedSandbox> {
  // Tidy first: it frees room, and it is how copies that nobody came back for
  // are removed without a scheduler of its own.
  await purgeExpiredSandboxes(now, { limits }).catch((error) => console.warn("[demo] purge failed", error));

  const decision = canCreateSandbox(await countSandboxes(now, limits), limits);
  if (!decision.ok) return decision;

  const userId = newSandboxId(now, randomUUID());
  await seedDemoSandbox({ db, userId, collaboratorUserId: collaboratorId() });
  const expiresAt = now + limits.lifetimeMs;
  return { ok: true, userId, expiresAt, token: signSandboxToken(userId, expiresAt, demoSecret()) };
}
