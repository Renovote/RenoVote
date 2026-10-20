/**
 * Commercial entitlement tiers. Each commercial customer is a tenant — one
 * running instance of this app — so a tier applies to the whole instance,
 * not to an individual user row. Selfhost instances ignore this entirely
 * and are always unlimited (see server/entitlements.ts).
 *
 * This is a local stub: the real source of truth will be the
 * openstarterkit.dev entitlements server, which doesn't exist yet. Until
 * then the tier is just an env var (PLAN_TIER) read in
 * server/config/runtime.ts.
 */
export const PLAN_TIERS = ["free", "plus", "pro", "business"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export function isPlanTier(value: string): value is PlanTier {
  return (PLAN_TIERS as readonly string[]).includes(value);
}

export type AffiliateControl = "renovote" | "creator";
export type AddOnsIncluded = "separate" | "some" | "most";

export interface EntitlementLimits {
  /** Total projects across the whole tenant. */
  maxActiveProjects: number;
  /** Total asset storage across the whole tenant, in bytes. */
  storageBytes: number;
  /** Total distinct people added as project members across the tenant. */
  maxCollaborators: number;
  /** Total projects with their showcase published publicly. */
  maxPublicShowcases: number;
  /** Featured items (products), capped per individual project. */
  maxItemsPerProject: number;
  /** Whether a replaced/original image is kept rather than deleted immediately. */
  originalImageRetention: boolean;
  /** Whether new photos are converted to WebP in the browser before upload,
   *  unless the person turns it off (or on) in their own profile settings. A
   *  default only: the profile setting always wins. On for the free plan, where
   *  storage is tight; off elsewhere, including selfhost. */
  imageCompressionDefault: boolean;
  /** Whether the public showcase shows "Powered by RenoVote" branding. */
  renovoteBranding: boolean;
  /** Who manages affiliate links on featured items. Not yet enforced — no
   *  affiliate-network integration exists in this codebase yet. */
  affiliateControl: AffiliateControl;
  /** How much of the future paid add-on catalog is bundled in. Informational
   *  only — there's no add-on system yet. */
  addOnsIncluded: AddOnsIncluded;
  /** Whether the owner can change the workspace's subdomain from its random
   *  default. Not enforced here — the control plane (RenoVote SaaS) owns
   *  workspace-address editing; kept in sync for the same reason as the rest
   *  of this file. */
  customSubdomain: boolean;
  /** Scrapbook notes on the public showcase. */
  showcaseNotes: boolean;
  showcaseVideo: boolean;
  /** Curated fonts and color palettes for the public showcase. */
  showcasePersonalization: boolean;
  /** Whether the workspace can answer on a domain the owner brings
   *  themselves, via CNAME. Same caveat as customSubdomain above. */
  customDomain: boolean;
  /** MCP access: API tokens that let an AI client read and change the workspace. */
  mcpAccess: boolean;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

export const ENTITLEMENT_LIMITS: Record<PlanTier, EntitlementLimits> = {
  free: {
    maxActiveProjects: 1,
    storageBytes: 100 * MB,
    maxCollaborators: 1,
    maxPublicShowcases: 1,
    maxItemsPerProject: 50,
    originalImageRetention: false,
    imageCompressionDefault: true,
    renovoteBranding: true,
    affiliateControl: "renovote",
    addOnsIncluded: "separate",
    customSubdomain: false,
    showcaseNotes: false,
    showcaseVideo: false,
    showcasePersonalization: false,
    customDomain: false,
    mcpAccess: false,
  },
  plus: {
    maxActiveProjects: 3,
    storageBytes: 5 * GB,
    maxCollaborators: 5,
    maxPublicShowcases: 3,
    maxItemsPerProject: 500,
    originalImageRetention: true,
    imageCompressionDefault: false,
    renovoteBranding: false,
    affiliateControl: "creator",
    addOnsIncluded: "separate",
    customSubdomain: true,
    showcaseNotes: true,
    showcaseVideo: true,
    showcasePersonalization: true,
    customDomain: false,
    mcpAccess: false,
  },
  pro: {
    maxActiveProjects: 15,
    storageBytes: 25 * GB,
    maxCollaborators: 50,
    maxPublicShowcases: 15,
    maxItemsPerProject: 2500,
    originalImageRetention: true,
    imageCompressionDefault: false,
    renovoteBranding: false,
    affiliateControl: "creator",
    addOnsIncluded: "some",
    customSubdomain: true,
    showcaseNotes: true,
    showcaseVideo: true,
    showcasePersonalization: true,
    customDomain: false,
    mcpAccess: true,
  },
  business: {
    maxActiveProjects: 50,
    storageBytes: 100 * GB,
    maxCollaborators: 250,
    maxPublicShowcases: 50,
    maxItemsPerProject: 10000,
    originalImageRetention: true,
    imageCompressionDefault: false,
    renovoteBranding: false,
    affiliateControl: "creator",
    addOnsIncluded: "most",
    customSubdomain: true,
    showcaseNotes: true,
    showcaseVideo: true,
    showcasePersonalization: true,
    customDomain: true,
    mcpAccess: true,
  },
};

/** Selfhost instances, and the entitlements test escape hatch, use this. */
export const UNLIMITED_ENTITLEMENTS: EntitlementLimits = {
  maxActiveProjects: Infinity,
  storageBytes: Infinity,
  maxCollaborators: Infinity,
  maxPublicShowcases: Infinity,
  maxItemsPerProject: Infinity,
  originalImageRetention: true,
  imageCompressionDefault: false,
  renovoteBranding: false,
  affiliateControl: "creator",
  addOnsIncluded: "most",
  customSubdomain: true,
  showcaseNotes: true,
  showcaseVideo: true,
  showcasePersonalization: true,
  customDomain: true,
  mcpAccess: true,
};

export type ShowcaseFeatures = Pick<EntitlementLimits, "showcaseNotes" | "showcasePersonalization"> & { showcaseVideo?: boolean; affiliateControl?: AffiliateControl };
