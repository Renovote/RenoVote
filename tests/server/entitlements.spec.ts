import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { PLAN_TIERS, ENTITLEMENT_LIMITS, UNLIMITED_ENTITLEMENTS } from "../../contracts/entitlements";

// server/entitlements.ts imports server/db, which opens a real (libsql)
// connection at module load — point it at a throwaway file so importing the
// module under test doesn't touch the dev/production database.
const directory = await mkdtemp(path.join(tmpdir(), "renovote-entitlements-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";

const { withEntitlementLock, entitlementMessages, EntitlementLimitError } = await import("../../server/entitlements");

afterAll(async () => {
  const { connections } = await import("../../server/db");
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

describe("withEntitlementLock", () => {
  it("serializes concurrent check-then-write sequences instead of interleaving them", async () => {
    // Simulates the real race: two "requests" each read a shared counter,
    // wait (a stand-in for a DB round trip), then only proceed if under a
    // limit. Without the lock, both reads can happen before either write,
    // letting both through; the whole point of withEntitlementLock is to
    // make that impossible.
    let used = 0;
    const limit = 1;
    const accepted: number[] = [];

    const attempt = (id: number) =>
      withEntitlementLock(async () => {
        const current = used;
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (current < limit) {
          used = current + 1;
          accepted.push(id);
        }
      });

    await Promise.all([attempt(1), attempt(2), attempt(3)]);

    expect(used).toBe(1);
    expect(accepted).toHaveLength(1);
  });

  it("keeps serializing subsequent calls after one throws", async () => {
    const order: string[] = [];

    await expect(
      withEntitlementLock(async () => {
        order.push("first");
        throw new EntitlementLimitError("over limit");
      }),
    ).rejects.toThrow(EntitlementLimitError);

    await withEntitlementLock(async () => {
      order.push("second");
    });

    expect(order).toEqual(["first", "second"]);
  });

  it("returns the wrapped function's resolved value", async () => {
    const value = await withEntitlementLock(async () => 42);
    expect(value).toBe(42);
  });
});

describe("entitlementMessages", () => {
  it("pluralizes based on the limit", () => {
    expect(entitlementMessages.maxActiveProjects(1)).toContain("1 active project.");
    expect(entitlementMessages.maxActiveProjects(3)).toContain("3 active projects.");
  });

  it("formats storage limits in MB", () => {
    expect(entitlementMessages.storageBytes(100 * 1024 * 1024)).toContain("100 MB");
  });
});

describe("EntitlementLimitError", () => {
  it("carries a 403 status for the Hono error handler", () => {
    const error = new EntitlementLimitError("nope");
    expect(error.status).toBe(403);
    expect(error).toBeInstanceOf(Error);
  });
});

describe("plan tier data", () => {
  it("defines every limit for every plan tier", () => {
    for (const tier of PLAN_TIERS) {
      const limits = ENTITLEMENT_LIMITS[tier];
      expect(limits.maxActiveProjects).toBeGreaterThan(0);
      expect(limits.storageBytes).toBeGreaterThan(0);
      expect(limits.maxCollaborators).toBeGreaterThan(0);
      expect(limits.maxPublicShowcases).toBeGreaterThan(0);
      expect(limits.maxItemsPerProject).toBeGreaterThan(0);
    }
  });

  it("selfhost/unlimited entitlements have no numeric ceiling", () => {
    expect(UNLIMITED_ENTITLEMENTS.maxActiveProjects).toBe(Infinity);
    expect(UNLIMITED_ENTITLEMENTS.storageBytes).toBe(Infinity);
    expect(UNLIMITED_ENTITLEMENTS.maxCollaborators).toBe(Infinity);
    expect(UNLIMITED_ENTITLEMENTS.maxPublicShowcases).toBe(Infinity);
    expect(UNLIMITED_ENTITLEMENTS.maxItemsPerProject).toBe(Infinity);
  });
});
