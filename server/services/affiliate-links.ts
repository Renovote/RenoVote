import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { affiliateLookups, type AffiliateLookup } from "@database/schema";
import { stripAffiliate } from "../../contracts/affiliate-links";
import type { AffiliateControl } from "../../contracts/entitlements";
import { runtimeConfig } from "../config/runtime";
import { db } from "../db";

// What a visitor to a public showcase gets for a product link, on plans where
// RenoVote controls affiliate revenue (the free plan):
//
//   1. the owner's saved link is never modified (upgrading brings it back);
//   2. short links are expanded, so credit hidden behind amzn.to can be seen;
//   3. the owner's affiliate credit is removed, leaving the plain product link;
//   4. RenoVote's main site is asked whether it has its own affiliate link for
//      that product. If so, that link is shown (and the card tells visitors
//      RenoVote may earn commissions); until it says so, the plain link is shown.
//
// Step 4 can take minutes on the main site's side, so nothing ever waits for it.
// A visitor is always answered at once, with the plain link unless a partner link
// has already been found. The question is asked in the background with short
// requests, the answer is stored in the database (a Cloudflare Worker keeps no
// memory between requests), and an unanswered or failed question is retried on a
// backoff schedule: when a visitor next loads a showcase that is due, and by the
// periodic sweep where the runtime has one. Paid plans and self-hosted installs
// are served as saved and never ask.

export interface PublicLinkInput {
  sourceUrl: string | null;
  /** Set on items whose link is already RenoVote's own (e.g. the sample project). */
  renovoteAffiliate: boolean;
}

export interface AffiliateDeps {
  fetch?: typeof fetch;
  lookupUrl?: string | null;
  lookupToken?: string;
  timeoutMs?: number;
  now?: () => number;
  /** Where to run the slow part (ctx.waitUntil on Workers). Defaults to just letting it run. */
  background?: (work: Promise<unknown>) => void;
}

// --- short links -------------------------------------------------------------

// Hosts whose links are just a redirect to the real page. We read the redirect's
// Location header and never request the destination, so a short link can't make
// the server fetch an address of someone else's choosing. Each hop we do make is
// to a host on this fixed list.
const SHORT_LINK_HOSTS = new Set(["amzn.to", "a.co", "amzn.eu", "amzn.asia", "geni.us", "bit.ly", "tinyurl.com"]);
const MAX_SHORT_LINK_HOPS = 3;
const SHORT_LINK_TIMEOUT_MS = 2500;
const EXPANDED_TTL_MS = 60 * 60 * 1000;
const expandedCache = new Map<string, { value: string; expires: number }>();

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

function isWebUrl(value: string): boolean {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

// --- the schedule ----------------------------------------------------------------

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
// Wait before asking again after the 1st, 2nd, ... unanswered or failed attempt.
// After the last one the product rests for FAILED_RETRY_MS, then starts over.
export const RETRY_BACKOFF_MS = [1 * MINUTE, 5 * MINUTE, 15 * MINUTE, HOUR, 3 * HOUR];
const MAX_ATTEMPTS = RETRY_BACKOFF_MS.length;
const FAILED_RETRY_MS = 6 * HOUR;
const NONE_RECHECK_MS = 6 * HOUR; // "no partner link": a new partnership is picked up within hours
const MATCH_RECHECK_MS = 24 * HOUR; // a partner link is re-confirmed daily
const CLAIM_LEASE_MS = 2 * MINUTE; // while one request is asking, others leave the row alone
const BATCH_SIZE = 100;
const SWEEP_LIMIT = 500;

const iso = (ms: number) => new Date(ms).toISOString();
const isDue = (row: AffiliateLookup, now: number) => Date.parse(row.nextAttemptAt) <= now;

// --- asking the main site ----------------------------------------------------------

// The envelope is checked here; each match is judged on its own, so one bad entry
// costs that product its partner link, not the whole showcase's. `pending` lists
// the products the main site has started on but can't answer yet.
const lookupResponse = z.object({ matches: z.record(z.unknown()), pending: z.array(z.string()).optional() });
const lookupMatch = z.object({ url: z.string().max(2048) });

type Outcome = { kind: "match"; url: string } | { kind: "none" } | { kind: "pending" };

async function askMainSite(urls: string[], deps: Required<Pick<AffiliateDeps, "fetch" | "timeoutMs">> & AffiliateDeps): Promise<Map<string, Outcome>> {
  const response = await deps.fetch(deps.lookupUrl as string, {
    method: "POST",
    headers: { "content-type": "application/json", ...(deps.lookupToken ? { authorization: `Bearer ${deps.lookupToken}` } : {}) },
    body: JSON.stringify({ urls }),
    signal: AbortSignal.timeout(deps.timeoutMs),
  });
  const parsed = response.ok ? lookupResponse.safeParse(await response.json()) : null;
  if (!parsed?.success) throw new Error("lookup unavailable");
  const pending = new Set(parsed.data.pending ?? []);
  const outcomes = new Map<string, Outcome>();
  for (const url of urls) {
    const entry = lookupMatch.safeParse(parsed.data.matches[url]);
    if (entry.success && isWebUrl(entry.data.url)) outcomes.set(url, { kind: "match", url: entry.data.url });
    else outcomes.set(url, pending.has(url) ? { kind: "pending" } : { kind: "none" });
  }
  return outcomes;
}

function resolvedDeps(overrides: AffiliateDeps) {
  return {
    fetch: overrides.fetch ?? globalThis.fetch,
    lookupUrl: overrides.lookupUrl === undefined ? runtimeConfig.affiliate.lookupUrl : overrides.lookupUrl,
    lookupToken: overrides.lookupToken ?? runtimeConfig.affiliate.lookupToken,
    timeoutMs: overrides.timeoutMs ?? runtimeConfig.affiliate.lookupTimeoutMs,
    now: overrides.now ?? Date.now,
    background: overrides.background,
  };
}

// --- storing what it said ----------------------------------------------------------

async function loadRows(urls: string[]): Promise<Map<string, AffiliateLookup>> {
  const rows = new Map<string, AffiliateLookup>();
  for (let start = 0; start < urls.length; start += BATCH_SIZE) {
    const found = await db.select().from(affiliateLookups).where(inArray(affiliateLookups.cleanUrl, urls.slice(start, start + BATCH_SIZE)));
    for (const row of found) rows.set(row.cleanUrl, row);
  }
  return rows;
}

/**
 * Takes the right to ask about this row for the next couple of minutes. Two requests
 * can read the same row at once; only the one whose update still sees the attempt
 * count it read wins, so each product is asked about once, not once per visitor.
 */
async function claim(row: AffiliateLookup, now: number): Promise<AffiliateLookup | null> {
  const [claimed] = await db
    .update(affiliateLookups)
    .set({ attempts: row.attempts + 1, nextAttemptAt: iso(now + CLAIM_LEASE_MS) })
    .where(and(eq(affiliateLookups.cleanUrl, row.cleanUrl), eq(affiliateLookups.attempts, row.attempts)))
    .returning();
  return claimed ?? null;
}

async function settle(row: AffiliateLookup, outcome: Outcome | "error", now: number): Promise<void> {
  const checkedAt = iso(now);
  let change: Partial<AffiliateLookup>;
  if (outcome !== "error" && outcome.kind === "match") {
    change = { status: "match", affiliateUrl: outcome.url, attempts: 0, nextAttemptAt: iso(now + MATCH_RECHECK_MS), checkedAt };
  } else if (outcome !== "error" && outcome.kind === "none") {
    change = { status: "none", affiliateUrl: null, attempts: 0, nextAttemptAt: iso(now + NONE_RECHECK_MS), checkedAt };
  } else if (row.attempts >= MAX_ATTEMPTS) {
    // Gave up for now. A partner link we already had keeps being served.
    change = { status: row.affiliateUrl ? "match" : "failed", attempts: 0, nextAttemptAt: iso(now + FAILED_RETRY_MS), checkedAt };
  } else {
    change = { status: row.affiliateUrl ? "match" : "pending", nextAttemptAt: iso(now + RETRY_BACKOFF_MS[row.attempts - 1]), checkedAt };
  }
  await db.update(affiliateLookups).set(change).where(eq(affiliateLookups.cleanUrl, row.cleanUrl));
}

// Background work in flight, so tests (and a graceful shutdown) can wait for it.
const inflight = new Set<Promise<unknown>>();
function track<T>(work: Promise<T>): Promise<T> {
  inflight.add(work);
  void work.then(
    () => inflight.delete(work),
    () => inflight.delete(work),
  );
  return work;
}
export async function idleAffiliateLookups(): Promise<void> {
  while (inflight.size) await Promise.allSettled([...inflight]);
}

/** Asks the main site about these products (those due), and stores the answers. */
export async function runLookupAttempts(urls: string[], overrides: AffiliateDeps = {}): Promise<void> {
  const deps = resolvedDeps(overrides);
  if (!deps.lookupUrl || !urls.length) return;
  const now = deps.now();
  const rows = await loadRows(urls);
  const claimed: AffiliateLookup[] = [];
  for (const url of urls) {
    const row = rows.get(url);
    if (!row || !isDue(row, now)) continue;
    const mine = await claim(row, now);
    if (mine) claimed.push(mine);
  }
  // Batches are asked at the same time, not one after another: each may take up to
  // the full timeout, and on a Worker they all have to finish inside the ~30 second
  // window background work gets after the response.
  const batches: AffiliateLookup[][] = [];
  for (let start = 0; start < claimed.length; start += BATCH_SIZE) batches.push(claimed.slice(start, start + BATCH_SIZE));
  await Promise.all(
    batches.map(async (batch) => {
      let outcomes: Map<string, Outcome> | null = null;
      try {
        outcomes = await askMainSite(
          batch.map((row) => row.cleanUrl),
          { ...deps, lookupUrl: deps.lookupUrl },
        );
      } catch {
        // Down, slow, or answering nonsense: every product in the batch is retried on the backoff schedule.
      }
      for (const row of batch) await settle(row, outcomes?.get(row.cleanUrl) ?? "error", deps.now());
    }),
  );
}

/**
 * Asks about everything that is due, whether or not anyone is looking at its
 * showcase. Run from a Cloudflare cron trigger, or on an interval on Node.
 */
export async function sweepAffiliateLookups(overrides: AffiliateDeps = {}): Promise<number> {
  const deps = resolvedDeps(overrides);
  if (!deps.lookupUrl) return 0;
  const now = deps.now();
  const due = (await db.select().from(affiliateLookups).limit(SWEEP_LIMIT)).filter((row) => isDue(row, now));
  await track(runLookupAttempts(due.map((row) => row.cleanUrl), overrides));
  return due.length;
}

// --- public API ----------------------------------------------------------------

/**
 * One result per input, in order, answered at once from what is already known.
 * Inputs that need no change come back as the same object.
 */
export async function resolvePublicLinks(
  items: PublicLinkInput[],
  affiliateControl: AffiliateControl,
  overrides: AffiliateDeps = {},
): Promise<PublicLinkInput[]> {
  if (affiliateControl !== "renovote") return items;
  const deps = resolvedDeps(overrides);

  // Already ours, or nothing to resolve: leave alone.
  const sources = items.map((item) => (item.renovoteAffiliate || !item.sourceUrl || !isWebUrl(item.sourceUrl) ? null : item.sourceUrl));

  const cleaned = await Promise.all(
    sources.map(async (source) => {
      if (!source) return null;
      const now = deps.now();
      const cached = expandedCache.get(source);
      const expanded = cached && cached.expires > now ? cached.value : await expandShortLink(source, deps.fetch);
      if (!cached || cached.expires <= now) expandedCache.set(source, { value: expanded, expires: now + EXPANDED_TTL_MS });
      return stripAffiliate(expanded);
    }),
  );

  // Partner links found so far. Anything that goes wrong here costs the visitor
  // nothing but the partner link: they still get the plain one.
  const ours = new Map<string, string>();
  const unique = [...new Set(cleaned.filter((url): url is string => url !== null && isWebUrl(url)))];
  if (deps.lookupUrl && unique.length) {
    try {
      const now = deps.now();
      let rows = await loadRows(unique);
      const unseen = unique.filter((url) => !rows.has(url));
      if (unseen.length) {
        await db
          .insert(affiliateLookups)
          .values(unseen.map((cleanUrl) => ({ cleanUrl, status: "pending", attempts: 0, nextAttemptAt: iso(now) })))
          .onConflictDoNothing();
        rows = await loadRows(unique);
      }
      for (const row of rows.values()) if (row.status === "match" && row.affiliateUrl) ours.set(row.cleanUrl, row.affiliateUrl);
      const due = [...rows.values()].filter((row) => isDue(row, now)).map((row) => row.cleanUrl);
      if (due.length) {
        const work = track(runLookupAttempts(due, overrides));
        (deps.background ?? ((promise) => void promise.catch(() => undefined)))(work);
      }
    } catch (error) {
      console.error(JSON.stringify({ level: "error", event: "affiliate_lookup_state_failed", error: { message: error instanceof Error ? error.message : String(error) } }));
    }
  }

  return items.map((item, index) => {
    const clean = cleaned[index];
    if (clean === null) return item;
    const partnerLink = ours.get(clean);
    return partnerLink ? { sourceUrl: partnerLink, renovoteAffiliate: true } : { sourceUrl: clean, renovoteAffiliate: false };
  });
}

export function clearAffiliateCaches(): void {
  expandedCache.clear();
}
