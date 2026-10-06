import { z } from "zod";
import { stripAffiliate } from "../../contracts/affiliate-links";
import type { AffiliateControl } from "../../contracts/entitlements";
import { runtimeConfig } from "../config/runtime";

// What a visitor to a public showcase gets for a product link, on plans where
// RenoVote controls affiliate revenue (the free plan):
//
//   1. the owner's saved link is never modified (upgrading brings it back);
//   2. short links are expanded, so credit hidden behind amzn.to can be seen;
//   3. the owner's affiliate credit is removed, leaving the plain product link;
//   4. RenoVote's main site is asked whether it has its own affiliate link for
//      that product. If so, that link is shown instead (and the card tells
//      visitors RenoVote may earn commissions); otherwise the plain link is.
//
// Every step is best effort: a slow or failing lookup never delays or breaks a
// showcase, it just means the plain link is shown. Paid plans and self-hosted
// installs are served as saved.

export interface PublicLinkInput {
  sourceUrl: string | null;
  /** Set on items whose link is already RenoVote's own (e.g. the sample project). */
  renovoteAffiliate: boolean;
}

export interface AffiliateDeps {
  fetch?: typeof fetch;
  lookupUrl?: string | null;
  lookupToken?: string;
  now?: () => number;
}

// --- short links -------------------------------------------------------------

// Hosts whose links are just a redirect to the real page. We read the redirect's
// Location header and never request the destination, so a short link can't make
// the server fetch an address of someone else's choosing. Each hop we do make is
// to a host on this fixed list.
const SHORT_LINK_HOSTS = new Set(["amzn.to", "a.co", "amzn.eu", "amzn.asia", "geni.us", "bit.ly", "tinyurl.com"]);
const MAX_SHORT_LINK_HOPS = 3;
const SHORT_LINK_TIMEOUT_MS = 2500;

async function expandShortLink(url: string, doFetch: typeof fetch): Promise<string> {
  let current = url;
  for (let hop = 0; hop < MAX_SHORT_LINK_HOPS; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return current;
    }
    if (!/^https?:$/.test(parsed.protocol) || !SHORT_LINK_HOSTS.has(parsed.hostname.toLowerCase())) return current;
    try {
      const response = await doFetch(current, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(SHORT_LINK_TIMEOUT_MS) });
      void response.body?.cancel().catch(() => undefined);
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) return current;
      current = new URL(location, current).toString();
    } catch {
      return current;
    }
  }
  return current;
}

// --- RenoVote's own affiliate links ---------------------------------------------

const LOOKUP_TIMEOUT_MS = 2000;
const LOOKUP_BATCH_SIZE = 100;
const HIT_TTL_MS = 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;

// What the main site answers. `matches` is keyed by the product URL we sent;
// a product it has no affiliate link for is simply absent. Only the envelope is
// checked here; each match is judged on its own below, so one bad entry costs
// that product its partner link, not the whole showcase's.
const lookupResponse = z.object({ matches: z.record(z.unknown()) });
const lookupMatch = z.object({ url: z.string().max(2048) });

interface CacheEntry<T> {
  value: T;
  expires: number;
}
const expandedCache = new Map<string, CacheEntry<string>>();
const lookupCache = new Map<string, CacheEntry<string | null>>();

export function clearAffiliateCaches(): void {
  expandedCache.clear();
  lookupCache.clear();
}

function fresh<T>(entry: CacheEntry<T> | undefined, now: number): entry is CacheEntry<T> {
  return entry !== undefined && entry.expires > now;
}

function isWebUrl(value: string): boolean {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * Asks the main RenoVote site, in one request, which of these product URLs it has
 * its own affiliate link for. Only cleaned product URLs are sent: nothing about
 * the owner, the project or the showcase.
 */
async function lookupMatches(urls: string[], deps: Required<Pick<AffiliateDeps, "fetch" | "now">> & AffiliateDeps): Promise<Map<string, string>> {
  const now = deps.now();
  const missing = urls.filter((url) => !fresh(lookupCache.get(url), now));
  if (missing.length && deps.lookupUrl) {
    for (let start = 0; start < missing.length; start += LOOKUP_BATCH_SIZE) {
      const batch = missing.slice(start, start + LOOKUP_BATCH_SIZE);
      try {
        const response = await deps.fetch(deps.lookupUrl, {
          method: "POST",
          headers: { "content-type": "application/json", ...(deps.lookupToken ? { authorization: `Bearer ${deps.lookupToken}` } : {}) },
          body: JSON.stringify({ urls: batch }),
          signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
        });
        const parsed = response.ok ? lookupResponse.safeParse(await response.json()) : null;
        if (!parsed?.success) throw new Error("lookup unavailable");
        for (const url of batch) {
          const entry = lookupMatch.safeParse(parsed.data.matches[url]);
          const match = entry.success && isWebUrl(entry.data.url) ? entry.data.url : null;
          lookupCache.set(url, { value: match, expires: now + (match ? HIT_TTL_MS : MISS_TTL_MS) });
        }
      } catch {
        // Down, slow, or answering nonsense: show the plain link, and don't ask again for a minute.
        for (const url of batch) lookupCache.set(url, { value: null, expires: now + FAILURE_TTL_MS });
      }
    }
  }
  const found = new Map<string, string>();
  for (const url of urls) {
    const entry = lookupCache.get(url);
    if (entry?.value) found.set(url, entry.value);
  }
  return found;
}

// --- public API ----------------------------------------------------------------

/** One result per input, in order. Inputs that need no change come back as the same object. */
export async function resolvePublicLinks(
  items: PublicLinkInput[],
  affiliateControl: AffiliateControl,
  overrides: AffiliateDeps = {},
): Promise<PublicLinkInput[]> {
  if (affiliateControl !== "renovote") return items;
  const deps = {
    fetch: overrides.fetch ?? globalThis.fetch,
    lookupUrl: overrides.lookupUrl === undefined ? runtimeConfig.affiliate.lookupUrl : overrides.lookupUrl,
    lookupToken: overrides.lookupToken ?? runtimeConfig.affiliate.lookupToken,
    now: overrides.now ?? Date.now,
  };

  // Already ours, or nothing to resolve: leave alone.
  const sources = items.map((item) => (item.renovoteAffiliate || !item.sourceUrl || !isWebUrl(item.sourceUrl) ? null : item.sourceUrl));

  const cleaned = await Promise.all(
    sources.map(async (source) => {
      if (!source) return null;
      const now = deps.now();
      const cached = expandedCache.get(source);
      const expanded = fresh(cached, now) ? cached.value : await expandShortLink(source, deps.fetch);
      if (!fresh(cached, now)) expandedCache.set(source, { value: expanded, expires: now + HIT_TTL_MS });
      return stripAffiliate(expanded);
    }),
  );

  const matches = await lookupMatches([...new Set(cleaned.filter((url): url is string => url !== null && isWebUrl(url)))], deps);

  return items.map((item, index) => {
    const clean = cleaned[index];
    if (clean === null) return item;
    const ours = matches.get(clean);
    return ours ? { sourceUrl: ours, renovoteAffiliate: true } : { sourceUrl: clean, renovoteAffiliate: false };
  });
}
