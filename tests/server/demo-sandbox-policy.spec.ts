import { describe, expect, it } from "vitest";
import {
  MAX_ACTIVE_SANDBOXES,
  MAX_CREATED_PER_MINUTE,
  SANDBOX_LIFETIME_MS,
  MIN_RESET_AGE_MS,
  canCreateSandbox,
  newSandboxId,
  readCookie,
  resetWaitMs,
  sandboxCookie,
  sandboxCreatedAt,
  sandboxIdCutoff,
  signSandboxToken,
  verifySandboxToken,
} from "../../server/config/demo-sandbox-policy";

const SECRET = "test-secret-not-real";
const now = Date.parse("2026-10-19T12:00:00Z");
const id = newSandboxId(now, "0f3c1d3e-aaaa-bbbb-cccc-1234567890ab");

describe("sandbox ids", () => {
  it("carry their creation time", () => {
    expect(id.startsWith("dv-")).toBe(true);
    expect(sandboxCreatedAt(id)).toBe(now);
    expect(sandboxCreatedAt("demo-user")).toBeNull();
  });

  it("sort by age, so expiry is a string comparison", () => {
    const older = newSandboxId(now - SANDBOX_LIFETIME_MS - 1, "x");
    const newer = newSandboxId(now - 1000, "x");
    const cutoff = sandboxIdCutoff(now - SANDBOX_LIFETIME_MS);
    expect(older < cutoff).toBe(true);
    expect(newer < cutoff).toBe(false);
    expect(id > sandboxIdCutoff(now - 60_000)).toBe(true);
  });
});

describe("the visitor's cookie", () => {
  const expiresAt = now + SANDBOX_LIFETIME_MS;

  it("round trips", () => {
    const token = signSandboxToken(id, expiresAt, SECRET);
    expect(verifySandboxToken(token, SECRET, now)).toEqual({ userId: id, expiresAt });
  });

  it("is refused once expired", () => {
    const token = signSandboxToken(id, expiresAt, SECRET);
    expect(verifySandboxToken(token, SECRET, expiresAt)).toBeNull();
    expect(verifySandboxToken(token, SECRET, expiresAt + 1)).toBeNull();
  });

  it("cannot be forged, moved to another copy or stretched in time", () => {
    const token = signSandboxToken(id, expiresAt, SECRET);
    const [userId, exp, sig] = token.split(".");
    expect(verifySandboxToken(token, "another-secret", now)).toBeNull();
    expect(verifySandboxToken(`${newSandboxId(now, "other")}.${exp}.${sig}`, SECRET, now)).toBeNull();
    expect(verifySandboxToken(`${userId}.${Number(exp) + 3600_000}.${sig}`, SECRET, now)).toBeNull();
    expect(verifySandboxToken(`${userId}.${exp}.${sig}x`, SECRET, now)).toBeNull();
  });

  it("only ever names a sandbox, never the shared demo account", () => {
    const token = signSandboxToken("demo-user", expiresAt, SECRET);
    expect(verifySandboxToken(token, SECRET, now)).toBeNull();
  });

  it("refuses junk", () => {
    for (const junk of [undefined, null, "", "a", "a.b", "a.b.c.d", "dv-x.notanumber.sig"]) {
      expect(verifySandboxToken(junk as string, SECRET, now), String(junk)).toBeNull();
    }
  });

  it("is read from a cookie header and written with the right lifetime", () => {
    expect(readCookie("a=1; rv_demo=abc.def.ghi; b=2", "rv_demo")).toBe("abc.def.ghi");
    expect(readCookie("a=1", "rv_demo")).toBeNull();
    expect(readCookie(undefined, "rv_demo")).toBeNull();
    const cookie = sandboxCookie("tok", now + 90_000, now, true);
    expect(cookie).toContain("Max-Age=90");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(sandboxCookie("tok", now + 90_000, now, false)).not.toContain("Secure");
  });
});

describe("canCreateSandbox", () => {
  it("allows a copy while there is room", () => {
    expect(canCreateSandbox({ active: 0, createdLastMinute: 0 })).toEqual({ ok: true });
    expect(canCreateSandbox({ active: MAX_ACTIVE_SANDBOXES - 1, createdLastMinute: MAX_CREATED_PER_MINUTE - 1 })).toEqual({ ok: true });
  });

  it("refuses at capacity and when copies are being made too fast", () => {
    expect(canCreateSandbox({ active: MAX_ACTIVE_SANDBOXES, createdLastMinute: 0 })).toEqual({ ok: false, reason: "capacity" });
    expect(canCreateSandbox({ active: 0, createdLastMinute: MAX_CREATED_PER_MINUTE })).toEqual({ ok: false, reason: "rate" });
  });
});

describe("resetWaitMs", () => {
  it("makes a brand-new copy wait, and a settled one not", () => {
    const fresh = newSandboxId(now, "x");
    expect(resetWaitMs(fresh, now)).toBe(MIN_RESET_AGE_MS);
    expect(resetWaitMs(fresh, now + 5_000)).toBe(MIN_RESET_AGE_MS - 5_000);
    expect(resetWaitMs(fresh, now + MIN_RESET_AGE_MS)).toBe(0);
    expect(resetWaitMs(fresh, now + 10 * MIN_RESET_AGE_MS)).toBe(0);
  });

  it("has no opinion about anything that is not a copy", () => {
    expect(resetWaitMs("demo-user", now)).toBe(0);
  });
});
