import { createHmac, timingSafeEqual } from "node:crypto";

// Lets the control plane's own server read this tenant's usage snapshot on
// the owner's behalf (its billing page shows current/limit per meter). The
// obvious approach - the browser fetching this endpoint itself, carrying the
// SSO session cookie - doesn't work: that cookie is SameSite=Lax, which
// browsers never attach to a cross-site fetch, only to a top-level
// navigation. So the control plane's server asks instead, authenticated with
// AUTH_JWT_SECRET, the same secret this tenant was deployed with (see
// deployConfigFor in RenoVote SaaS's src/server/provisioning.ts) - no new
// credential to provision or rotate.
const PURPOSE = "control-plane-usage-read";
const SECRET = () => process.env.AUTH_JWT_SECRET ?? process.env.BETTER_AUTH_SECRET ?? "dev-secret-change-me";

function sign(exp: number): string {
  // Never accept tokens signed with the public dev fallback in production.
  if (SECRET() === "dev-secret-change-me" && process.env.NODE_ENV === "production") {
    throw new Error("Auth secret is not configured");
  }
  return createHmac("sha256", SECRET()).update(`${PURPOSE}:${exp}`).digest("base64url");
}

/** `Authorization` header value -> valid, unexpired, correctly signed or not. */
export function verifyControlPlaneUsageToken(header: string | null | undefined): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const [expPart, signaturePart] = header.slice("Bearer ".length).split(".");
  if (!expPart || !signaturePart) return false;

  const exp = Number(expPart);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;

  let expected: Buffer;
  try {
    expected = Buffer.from(sign(exp));
  } catch {
    return false;
  }
  const actual = Buffer.from(signaturePart);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
