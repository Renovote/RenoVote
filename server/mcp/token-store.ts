import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { db } from "../db";
import { mcpAuditLog, mcpDelegationJtis, mcpTokens, type McpToken } from "@database/schema";
import type { McpRole } from "./roles";

/** Token and audit-log persistence. Domain rules live in ./tokens.ts. */
export const tokenStore = {
  async insert(row: { userId: string; name: string; role: McpRole; tokenHash: string; tokenPrefix: string; expiresAt: Date | null }): Promise<McpToken> {
    const [created] = await db.insert(mcpTokens).values(row).returning();
    return created;
  },

  async listForUser(userId: string): Promise<McpToken[]> {
    return db.select().from(mcpTokens).where(eq(mcpTokens.userId, userId)).orderBy(desc(mcpTokens.createdAt));
  },

  async findByHash(tokenHash: string): Promise<McpToken | undefined> {
    const [row] = await db.select().from(mcpTokens).where(eq(mcpTokens.tokenHash, tokenHash));
    return row;
  },

  async revoke(id: string, userId: string): Promise<boolean> {
    const rows = await db
      .update(mcpTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(mcpTokens.id, id), eq(mcpTokens.userId, userId), isNull(mcpTokens.revokedAt)))
      .returning({ id: mcpTokens.id });
    return rows.length > 0;
  },

  async touch(id: string): Promise<void> {
    await db.update(mcpTokens).set({ lastUsedAt: new Date() }).where(eq(mcpTokens.id, id));
  },

  async audit(entry: { tokenId: string | null; userId: string; tool: string; method: string; path: string; status: number; source?: "token" | "help-chat" }): Promise<void> {
    await db.insert(mcpAuditLog).values(entry);
  },

  /** Remembers a signed request's id. False when it was already used, which is a replay. */
  async rememberDelegation(jti: string, expiresAt: Date): Promise<boolean> {
    // Expired ids are no use to anyone; clear them now and then rather than on every call.
    if (Math.random() < 0.1) await db.delete(mcpDelegationJtis).where(lt(mcpDelegationJtis.expiresAt, new Date()));
    const rows = await db.insert(mcpDelegationJtis).values({ jti, expiresAt }).onConflictDoNothing().returning({ jti: mcpDelegationJtis.jti });
    return rows.length > 0;
  },

  async recentAudit(userId: string, limit = 50) {
    return db.select().from(mcpAuditLog).where(eq(mcpAuditLog.userId, userId)).orderBy(desc(mcpAuditLog.createdAt)).limit(limit);
  },
};
