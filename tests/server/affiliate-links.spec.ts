import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("../../sql/seed-assets", () => ({ seedSampleAssets: vi.fn().mockResolvedValue(undefined) }));

const directory = await mkdtemp(path.join(tmpdir(), "renovote-affiliate-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
process.env.DATA_DIR = directory;
process.env.DATABASE_PROVIDER = "libsql";
process.env.DEPLOYMENT_MODE = "commercial";
process.env.PLAN_TIER = "free";
process.env.DB_FORCE_RESEED = "false";
process.env.BASE_URL = "http://localhost:5001";
process.env.BETTER_AUTH_URL = "http://localhost:5001";

const { bootstrapDatabase } = await import("../../server/sql-bootstrap");
const { db, connections } = await import("../../server/db");
const { affiliateLookups } = await import("../../server/database/schema");
const { clearAffiliateCaches, idleAffiliateLookups, resolvePublicLinks, runLookupAttempts, sweepAffiliateLookups, RETRY_BACKOFF_MS } = await import("../../server/services/affiliate-links");
type PublicLinkInput = import("../../server/services/affiliate-links").PublicLinkInput;

afterAll(async () => {
  connections.libsql?.close();
  await rm(directory, { recursive: true, force: true });
});

beforeEach(async () => {
  await bootstrapDatabase({ skipSeed: true });
  await db.delete(affiliateLookups);
  clearAffiliateCaches();
});

const LOOKUP = "https://lookup.test/api/affiliate/lookup";
const MIN = 60_000;
const HOUR = 60 * MIN;
const owner = (sourceUrl: string): PublicLinkInput => ({ sourceUrl, renovoteAffiliate: false });
const AMAZON = "https://www.amazon.com/dp/B0AFFILIATE?tag=owner-20&th=1";
const AMAZON_CLEAN = "https://www.amazon.com/dp/B0AFFILIATE?th=1";
const OURS = "https://www.amazon.com/dp/B0AFFILIATE?tag=renovote-20&th=1";

interface Call {
  url: string;
  method: string;
  redirect?: string;
  headers: Record<string, string>;
  body?: any;
}

/** A fake network: records every request and answers from `respond`. */
function network(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      redirect: init?.redirect,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { calls, fetch: fakeFetch, lookups: () => calls.filter((call) => call.url === LOOKUP) };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const redirect = (to: string, status = 301) => new Response(null, { status, headers: { location: to } });
const answer = (matches: Record<string, unknown>, pending: string[] = []) => json({ matches, pending });

/** A controllable clock, so retry schedules can be walked through without waiting. */
function clock(start = Date.UTC(2026, 9, 6, 12, 0, 0)) {
  let now = start;
  return { now: () => now, advance: (ms: number) => void (now += ms) };
}

/** Waits (briefly) for something that happens in the background to have happened. */
async function until(condition: () => boolean, what = "condition") {
  for (let i = 0; i < 400 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  if (!condition()) throw new Error(`Timed out waiting for ${what}`);
}

const rowFor = async (url: string) => (await db.select().from(affiliateLookups).where(eq(affiliateLookups.cleanUrl, url)))[0];

/** Resolves like a visitor would, then lets the background asking finish. */
async function visit(items: PublicLinkInput[], deps: Parameters<typeof resolvePublicLinks>[2]) {
  const result = await resolvePublicLinks(items, "renovote", deps);
  await idleAffiliateLookups();
  return result;
}

describe("who gets which link", () => {
  it("serves paid plans and self-hosted installs as saved, with no network or database traffic", async () => {
    const net = network(() => answer({}));
    const items = [owner(AMAZON)];
    expect(await resolvePublicLinks(items, "creator", { fetch: net.fetch, lookupUrl: LOOKUP })).toBe(items);
    expect(net.calls).toEqual([]);
    expect(await db.select().from(affiliateLookups)).toEqual([]);
  });

  it("cleans the owner's affiliate credit when there is no lookup to ask", async () => {
    const net = network(() => answer({}));
    const [link] = await resolvePublicLinks([owner(AMAZON)], "renovote", { fetch: net.fetch, lookupUrl: null });
    expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
    expect(net.calls).toEqual([]);
    expect(await db.select().from(affiliateLookups)).toEqual([]);
  });

  it("leaves RenoVote's own links, empty links and placeholders alone, and never asks about them", async () => {
    const net = network(() => answer({}));
    const ours = { sourceUrl: "https://www.amazon.com/dp/B0?tag=renovote-20", renovoteAffiliate: true };
    const none = { sourceUrl: null, renovoteAffiliate: false };
    const placeholder = owner("#");
    const out = await visit([ours, none, placeholder], { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(out[0]).toBe(ours);
    expect(out[1]).toBe(none);
    expect(out[2]).toBe(placeholder);
    expect(net.calls).toEqual([]);
  });
});

describe("a slow main site never slows a showcase", () => {
  it("answers the visitor at once with the plain link, and picks up the partner link once the main site replies", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const net = network(async () => {
      await gate; // the main site is "taking minutes"
      return answer({ [AMAZON_CLEAN]: { url: OURS } });
    });
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };

    try {
      const first = await resolvePublicLinks([owner(AMAZON)], "renovote", deps); // returns while the ask is still waiting
      expect(first[0]).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
      await until(() => net.lookups().length === 1, "the background ask to start");
      expect((await rowFor(AMAZON_CLEAN)).status).toBe("pending");

      // Visitors who arrive while it is still waiting are answered at once too, and don't ask again.
      expect((await resolvePublicLinks([owner(AMAZON)], "renovote", deps))[0].sourceUrl).toBe(AMAZON_CLEAN);
      expect(net.lookups()).toHaveLength(1);
    } finally {
      release(); // never leave a request hanging for the tests that follow
    }
    await idleAffiliateLookups();
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "match", affiliateUrl: OURS, attempts: 0 });
    expect((await resolvePublicLinks([owner(AMAZON)], "renovote", deps))[0]).toEqual({ sourceUrl: OURS, renovoteAffiliate: true });
  });

  it("asks once however many visitors arrive at the same moment", async () => {
    const net = network(() => answer({ [AMAZON_CLEAN]: { url: OURS } }));
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now };
    await Promise.all(Array.from({ length: 12 }, () => resolvePublicLinks([owner(AMAZON)], "renovote", deps)));
    await idleAffiliateLookups();
    expect(net.lookups()).toHaveLength(1);
    expect(net.lookups()[0].body).toEqual({ urls: [AMAZON_CLEAN] });
  });

  it("sends one batched request of cleaned product URLs only, with the token", async () => {
    const net = network(() => answer({ [AMAZON_CLEAN]: { url: OURS } }));
    const out = await visit([owner(AMAZON), owner("https://shop.example/p/9?aff=77&color=red"), owner(AMAZON)], { fetch: net.fetch, lookupUrl: LOOKUP, lookupToken: "s3cret", now: clock().now });
    expect(net.lookups()).toHaveLength(1);
    expect(net.lookups()[0].headers.authorization).toBe("Bearer s3cret");
    // Cleaned (no owner credit), de-duplicated, and nothing else: no ids, no project, no owner.
    expect(Object.keys(net.lookups()[0].body)).toEqual(["urls"]);
    expect([...net.lookups()[0].body.urls].sort()).toEqual([AMAZON_CLEAN, "https://shop.example/p/9?color=red"].sort());
    expect(JSON.stringify(net.lookups()[0].body)).not.toContain("owner-20");
    expect(out.map((link) => link.renovoteAffiliate)).toEqual([false, false, false]); // not answered yet in this visit
  });

  it("asks about every product link, including ones that never had affiliate credit", async () => {
    const plain = "https://www.homedepot.com/p/Some-Faucet/123456789";
    const net = network(() => answer({ [plain]: { url: `${plain}?partner=renovote` } }));
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };
    await visit([owner(plain), owner("https://small-shop.example/item/4")], deps);
    expect([...net.lookups()[0].body.urls].sort()).toEqual([plain, "https://small-shop.example/item/4"].sort());
    const [swapped, untouched] = await visit([owner(plain), owner("https://small-shop.example/item/4")], deps);
    expect(swapped).toEqual({ sourceUrl: `${plain}?partner=renovote`, renovoteAffiliate: true });
    expect(untouched).toEqual({ sourceUrl: "https://small-shop.example/item/4", renovoteAffiliate: false });
  });

  it("splits very large showcases across requests", async () => {
    const net = network(() => answer({}));
    const items = Array.from({ length: 230 }, (_, i) => owner(`https://shop.example/p/${i}?aff=1`));
    await visit(items, { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
    expect(net.lookups().map((call) => call.body.urls.length)).toEqual([100, 100, 30]);
  });
});

describe("retrying", () => {
  it("keeps showing the plain link while the main site says it is still working, asking again on a backoff", async () => {
    const answers = [answer({}, [AMAZON_CLEAN]), answer({}, [AMAZON_CLEAN]), answer({ [AMAZON_CLEAN]: { url: OURS } })];
    const net = network(() => answers.shift() ?? answer({}));
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };

    expect((await visit([owner(AMAZON)], deps))[0].sourceUrl).toBe(AMAZON_CLEAN);
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "pending", attempts: 1 });
    expect(Date.parse((await rowFor(AMAZON_CLEAN)).nextAttemptAt) - time.now()).toBe(RETRY_BACKOFF_MS[0]);

    time.advance(RETRY_BACKOFF_MS[0] - 1000); // not due yet: no new question
    await visit([owner(AMAZON)], deps);
    expect(net.lookups()).toHaveLength(1);

    time.advance(1000); // due
    expect((await visit([owner(AMAZON)], deps))[0].sourceUrl).toBe(AMAZON_CLEAN);
    expect(net.lookups()).toHaveLength(2);
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "pending", attempts: 2 });
    expect(Date.parse((await rowFor(AMAZON_CLEAN)).nextAttemptAt) - time.now()).toBe(RETRY_BACKOFF_MS[1]);

    time.advance(RETRY_BACKOFF_MS[1]);
    await visit([owner(AMAZON)], deps);
    expect(net.lookups()).toHaveLength(3);
    expect((await visit([owner(AMAZON)], deps))[0]).toEqual({ sourceUrl: OURS, renovoteAffiliate: true });
  });

  it("retries failures a few times, rests, then starts again, and never loses the plain link", async () => {
    let healthy = false;
    const net = network(() => (healthy ? answer({ [AMAZON_CLEAN]: { url: OURS } }) : new Response("down", { status: 503 })));
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };

    for (let attempt = 1; attempt <= RETRY_BACKOFF_MS.length; attempt++) {
      expect((await visit([owner(AMAZON)], deps))[0]).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
      expect(net.lookups()).toHaveLength(attempt);
      time.advance(RETRY_BACKOFF_MS[attempt - 1]);
    }
    // Five failures: it rests for six hours rather than hammering a service that is down.
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "failed", attempts: 0 });
    expect(Date.parse((await rowFor(AMAZON_CLEAN)).nextAttemptAt) - (time.now() - RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1])).toBe(6 * HOUR);
    await visit([owner(AMAZON)], deps);
    expect(net.lookups()).toHaveLength(5);

    healthy = true;
    time.advance(6 * HOUR);
    await visit([owner(AMAZON)], deps);
    expect((await visit([owner(AMAZON)], deps))[0]).toEqual({ sourceUrl: OURS, renovoteAffiliate: true });
  });

  it("treats timeouts, garbage and a bad envelope like any other failure", async () => {
    const failures: Array<() => Response | Promise<Response>> = [
      () => new Response("<html>not json</html>", { status: 200 }),
      () => json({ matches: "wrong shape" }),
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.reject(new DOMException("The operation timed out", "TimeoutError")),
      () => new Response("slow down", { status: 429 }),
    ];
    for (const failure of failures) {
      await db.delete(affiliateLookups);
      const net = network(failure);
      const [link] = await visit([owner(AMAZON)], { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
      expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
      expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "pending", attempts: 1 });
    }
  });

  it("re-checks 'no partner link' after six hours and a partner link after a day", async () => {
    let reply = answer({});
    const net = network(() => reply);
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };

    await visit([owner(AMAZON)], deps);
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "none" });
    time.advance(6 * HOUR - MIN);
    await visit([owner(AMAZON)], deps);
    expect(net.lookups()).toHaveLength(1); // not yet

    reply = answer({ [AMAZON_CLEAN]: { url: OURS } }); // a partnership was added
    time.advance(MIN);
    await visit([owner(AMAZON)], deps);
    expect((await visit([owner(AMAZON)], deps))[0].sourceUrl).toBe(OURS);

    // A day later the main site no longer has it: the partner link goes away.
    reply = answer({});
    time.advance(24 * HOUR);
    await visit([owner(AMAZON)], deps);
    expect((await visit([owner(AMAZON)], deps))[0]).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
  });

  it("keeps serving a partner link it already found while a re-check is failing", async () => {
    let up = true;
    const net = network(() => (up ? answer({ [AMAZON_CLEAN]: { url: OURS } }) : new Response("down", { status: 500 })));
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };
    await visit([owner(AMAZON)], deps);
    expect((await visit([owner(AMAZON)], deps))[0].sourceUrl).toBe(OURS);

    up = false;
    time.advance(24 * HOUR);
    for (let attempt = 0; attempt < RETRY_BACKOFF_MS.length + 1; attempt++) {
      expect((await visit([owner(AMAZON)], deps))[0]).toEqual({ sourceUrl: OURS, renovoteAffiliate: true });
      time.advance(HOUR * 3 + MIN);
    }
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "match", affiliateUrl: OURS });
  });

  it("asks about due products on a sweep even when nobody is viewing their showcase", async () => {
    const net = network(() => answer({ [AMAZON_CLEAN]: { url: OURS } }));
    const time = clock();
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: time.now };
    const down = network(() => new Response("down", { status: 503 }));
    await visit([owner(AMAZON), owner("https://shop.example/a?aff=1")], { ...deps, fetch: down.fetch }); // both fail and are waiting
    expect(await sweepAffiliateLookups(deps)).toBe(0); // nothing due yet
    expect(net.lookups()).toHaveLength(0);

    time.advance(RETRY_BACKOFF_MS[0]);
    expect(await sweepAffiliateLookups(deps)).toBe(2);
    expect(net.lookups()).toHaveLength(1);
    expect(net.lookups()[0].body.urls.sort()).toEqual([AMAZON_CLEAN, "https://shop.example/a"].sort());
    expect(await rowFor(AMAZON_CLEAN)).toMatchObject({ status: "match" });
  });

  it("does nothing on a sweep when lookups are switched off", async () => {
    const net = network(() => answer({}));
    expect(await sweepAffiliateLookups({ fetch: net.fetch, lookupUrl: null })).toBe(0);
    await runLookupAttempts([AMAZON_CLEAN], { fetch: net.fetch, lookupUrl: null });
    expect(net.calls).toEqual([]);
  });
});

describe("what the main site may answer", () => {
  it("judges each match on its own: one bad entry costs that product its partner link, not the whole showcase's", async () => {
    const good = "https://www.amazon.com/dp/B0GOOD?th=1";
    const net = network(() =>
      answer({ [good]: { url: "https://www.amazon.com/dp/B0GOOD?tag=renovote-20&th=1" }, "https://shop.example/a": null, "https://shop.example/b": { url: 42 }, "https://shop.example/c": { url: "javascript:alert(1)" }, "https://shop.example/d": "https://shop.example/d?ref=x" }),
    );
    const items = [owner(good), owner("https://shop.example/a"), owner("https://shop.example/b"), owner("https://shop.example/c"), owner("https://shop.example/d")];
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now };
    await visit(items, deps);
    const out = await visit(items, deps);
    expect(out[0]).toEqual({ sourceUrl: "https://www.amazon.com/dp/B0GOOD?tag=renovote-20&th=1", renovoteAffiliate: true });
    for (const [index, url] of ["a", "b", "c", "d"].entries()) {
      expect(out[index + 1], url).toEqual({ sourceUrl: `https://shop.example/${url}`, renovoteAffiliate: false });
    }
  });

  it("ignores extra fields and an answer for a URL it wasn't asked about", async () => {
    const asked = "https://www.amazon.com/dp/B0ASKED";
    const net = network(() => json({ version: 2, matches: { [asked]: { url: `${asked}?tag=renovote-20`, retailer: "Amazon", extra: true }, "https://elsewhere.example/x": { url: "https://evil.example/" } }, pending: [] }));
    const deps = { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now };
    await visit([owner(asked), owner("https://elsewhere.example/y")], deps);
    const [link, other] = await visit([owner(asked), owner("https://elsewhere.example/y")], deps);
    expect(link).toEqual({ sourceUrl: `${asked}?tag=renovote-20`, renovoteAffiliate: true });
    expect(other.sourceUrl).toBe("https://elsewhere.example/y"); // the unsolicited entry can't be used by another product
  });

  it("falls back to the plain link if the stored state can't be read", async () => {
    const net = network(() => answer({ [AMAZON_CLEAN]: { url: OURS } }));
    await connections.libsql!.execute("ALTER TABLE affiliate_lookups RENAME TO affiliate_lookups_away");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const [link] = await resolvePublicLinks([owner(AMAZON)], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
      expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
    } finally {
      quiet.mockRestore();
      await connections.libsql!.execute("ALTER TABLE affiliate_lookups_away RENAME TO affiliate_lookups");
    }
  });
});

describe("short links", () => {
  it("expands a known short link by reading its redirect, then cleans the page it points to", async () => {
    const net = network((call) => (call.url === "https://amzn.to/3abc" ? redirect(AMAZON) : answer({})));
    const [link] = await visit([owner("https://amzn.to/3abc")], { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
    expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
    expect(net.calls.find((call) => call.url === "https://amzn.to/3abc")).toMatchObject({ method: "GET", redirect: "manual" });
    expect(net.lookups()[0].body).toEqual({ urls: [AMAZON_CLEAN] });
  });

  it("never requests the destination, so a short link can't point the server at an address of its choosing", async () => {
    const net = network((call) => (call.url.startsWith("https://bit.ly/") ? redirect("http://169.254.169.254/latest/meta-data/") : answer({})));
    await visit([owner("https://bit.ly/evil")], { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
    const requested = net.calls.map((call) => call.url);
    expect(requested).toContain("https://bit.ly/evil");
    expect(requested.some((url) => url.includes("169.254") && !url.startsWith(LOOKUP))).toBe(false);
  });

  it("only ever fetches hosts on its fixed list of shorteners", async () => {
    const net = network(() => answer({}));
    await visit([owner("https://evil.example/redirect?aff=1"), owner("http://localhost:8080/admin?aff=1"), owner("https://10.0.0.5/x?aff=1")], { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
    expect(net.calls.filter((call) => call.method === "GET")).toEqual([]);
  });

  it("follows a short link that points at another short link, but only a few hops", async () => {
    const net = network((call) => {
      const hop = Number(call.url.match(/hop(\d+)/)?.[1] ?? NaN);
      return Number.isNaN(hop) ? answer({}) : redirect(`https://tinyurl.com/hop${hop + 1}`);
    });
    await visit([owner("https://tinyurl.com/hop1")], { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
    expect(net.calls.filter((call) => call.method === "GET")).toHaveLength(3);
  });

  it("uses the link as saved when the short link can't be read", async () => {
    for (const failure of [() => Promise.reject(new TypeError("fetch failed")), () => new Response("ok", { status: 200 }), () => new Response(null, { status: 302 })]) {
      clearAffiliateCaches();
      const net = network((call) => (call.method === "GET" ? failure() : answer({})));
      const [link] = await visit([owner("https://amzn.to/3abc")], { fetch: net.fetch, lookupUrl: LOOKUP, now: clock().now });
      expect(link).toEqual({ sourceUrl: "https://amzn.to/3abc", renovoteAffiliate: false });
    }
  });
});
