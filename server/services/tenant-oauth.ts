import { runtimeConfig } from "../config/runtime";

export interface TenantVerifiedProfile {
  id: string;
  email: string;
  name?: string;
  emailVerified?: boolean;
  image?: string;
}

/**
 * Confirms an access token from openstarterkit.dev's BetterAuth instance was
 * actually issued for *this* tenant, rather than trusting a claim embedded in
 * the token alone. Calls back to the upstream's (not-yet-built) tenant
 * verification endpoint with our tenant id and the token; only a positive,
 * matching response is accepted.
 *
 * Fails closed: any network error, non-200 response, or tenant mismatch
 * rejects the sign-in rather than letting it through.
 */
export async function verifyTenantAccessToken(accessToken: string): Promise<TenantVerifiedProfile | null> {
  const { tenantId, verifyUrl, clientId } = runtimeConfig.oauth;
  if (!tenantId || !verifyUrl) {
    console.error("[tenant-oauth] OAuth is not fully configured; rejecting sign-in.");
    return null;
  }

  let response: Response;
  try {
    response = await fetch(verifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, clientId, accessToken }),
    });
  } catch (error) {
    console.error("[tenant-oauth] Failed to reach tenant verification endpoint:", error);
    return null;
  }

  if (!response.ok) {
    console.error(`[tenant-oauth] Tenant verification endpoint returned ${response.status}.`);
    return null;
  }

  let payload: { valid?: boolean; tenantId?: string; user?: TenantVerifiedProfile };
  try {
    payload = await response.json();
  } catch (error) {
    console.error("[tenant-oauth] Tenant verification response was not valid JSON:", error);
    return null;
  }

  if (!payload.valid || payload.tenantId !== tenantId || !payload.user?.id || !payload.user?.email) {
    console.error("[tenant-oauth] Tenant verification rejected this token.");
    return null;
  }

  return payload.user;
}
