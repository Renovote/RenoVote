import { beforeEach, describe, expect, it } from "vitest";
import { clearAffiliateCaches, resolvePublicLinks, type PublicLinkInput } from "../../server/services/affiliate-links";

const LOOKUP = "https://lookup.test/api/affiliate/lookup";
const owner = (sourceUrl: string): PublicLinkInput => ({ sourceUrl, renovoteAffiliate: false });
const AMAZON = "https://www.amazon.com/dp/B0AFFILIATE?tag=owner-20&th=1";
const AMAZON_CLEAN = "https://www.amazon.com/dp/B0AFFILIATE?th=1";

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
  return { calls, fetch: fakeFetch };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const redirect = (to: string, status = 301) => new Response(null, { status, headers: { location: to } });

beforeEach(() => clearAffiliateCaches());

describe("who gets which link", () => {
  it("serves paid plans and self-hosted installs as saved, without any network traffic", async () => {
    const net = network(() => json({ matches: {} }));
    const items = [owner(AMAZON)];
    expect(await resolvePublicLinks(items, "creator", { fetch: net.fetch, lookupUrl: LOOKUP })).toBe(items);
    expect(net.calls).toEqual([]);
  });

  it("cleans the owner's affiliate credit on the free plan when there is no lookup to ask", async () => {
    const net = network(() => json({}));
    const [link] = await resolvePublicLinks([owner(AMAZON)], "renovote", { fetch: net.fetch, lookupUrl: null });
    expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
    expect(net.calls).toEqual([]);
  });

  it("leaves RenoVote's own links, empty links and placeholders alone, and never asks about them", async () => {
    const net = network(() => json({ matches: {} }));
    const ours = { sourceUrl: "https://www.amazon.com/dp/B0?tag=renovote-20", renovoteAffiliate: true };
    const none = { sourceUrl: null, renovoteAffiliate: false };
    const placeholder = owner("#");
    const out = await resolvePublicLinks([ours, none, placeholder], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(out[0]).toBe(ours);
    expect(out[1]).toBe(none);
    expect(out[2]).toBe(placeholder);
    expect(net.calls).toEqual([]);
  });
});

describe("asking the main RenoVote site for its own link", () => {
  it("sends one batched request of cleaned product URLs only, and uses the link it gets back", async () => {
    const net = network(() => json({ matches: { [AMAZON_CLEAN]: { url: "https://www.amazon.com/dp/B0AFFILIATE?tag=renovote-20&th=1" } } }));
    const out = await resolvePublicLinks(
      [owner(AMAZON), owner("https://shop.example/p/9?aff=77&color=red"), owner(AMAZON)],
      "renovote",
      { fetch: net.fetch, lookupUrl: LOOKUP, lookupToken: "s3cret" },
    );
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0]).toMatchObject({ url: LOOKUP, method: "POST" });
    expect(net.calls[0].headers.authorization).toBe("Bearer s3cret");
    // Cleaned (no owner credit), de-duplicated, and nothing else: no ids, no project, no owner.
    expect(net.calls[0].body).toEqual({ urls: [AMAZON_CLEAN, "https://shop.example/p/9?color=red"] });
    expect(JSON.stringify(net.calls[0].body)).not.toContain("owner-20");

    expect(out[0]).toEqual({ sourceUrl: "https://www.amazon.com/dp/B0AFFILIATE?tag=renovote-20&th=1", renovoteAffiliate: true });
    expect(out[1]).toEqual({ sourceUrl: "https://shop.example/p/9?color=red", renovoteAffiliate: false });
    expect(out[2]).toEqual(out[0]);
  });

  it("asks about every product link on the free plan, including ones that never had affiliate credit", async () => {
    const plain = "https://www.homedepot.com/p/Some-Faucet/123456789";
    const net = network(() => json({ matches: { [plain]: { url: "https://www.homedepot.com/p/Some-Faucet/123456789?partner=renovote" } } }));
    const [swapped, untouched] = await resolvePublicLinks([owner(plain), owner("https://small-shop.example/item/4")], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });

    // Nothing to strip, and still looked up: the point is to offer RenoVote's link wherever it has one.
    expect(net.calls[0].body).toEqual({ urls: [plain, "https://small-shop.example/item/4"] });
    expect(swapped).toEqual({ sourceUrl: "https://www.homedepot.com/p/Some-Faucet/123456789?partner=renovote", renovoteAffiliate: true });
    expect(untouched).toEqual({ sourceUrl: "https://small-shop.example/item/4", renovoteAffiliate: false });
  });

  it("splits very large showcases across requests", async () => {
    const net = network(() => json({ matches: {} }));
    const items = Array.from({ length: 230 }, (_, i) => owner(`https://shop.example/p/${i}?aff=1`));
    await resolvePublicLinks(items, "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(net.calls.map((call) => call.body.urls.length)).toEqual([100, 100, 30]);
  });

  it("falls back to the plain link when the lookup is down, slow, or talking nonsense", async () => {
    const failures: Array<() => Response | Promise<Response>> = [
      () => new Response("nope", { status: 500 }),
      () => new Response("<html>not json</html>", { status: 200 }),
      () => json({ matches: "wrong shape" }),
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.reject(new DOMException("The operation timed out", "TimeoutError")),
    ];
    for (const failure of failures) {
      clearAffiliateCaches();
      const net = network(failure);
      const [link] = await resolvePublicLinks([owner(AMAZON)], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
      expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
    }
  });

  it("ignores a match whose URL isn't a web link", async () => {
    for (const bad of ["javascript:alert(1)", "ftp://x.test/file", "not a url"]) {
      clearAffiliateCaches();
      const net = network(() => json({ matches: { [AMAZON_CLEAN]: { url: bad } } }));
      const [link] = await resolvePublicLinks([owner(AMAZON)], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
      expect(link.sourceUrl).toBe(AMAZON_CLEAN);
    }
  });

  it("judges each match on its own: one bad entry costs that product its partner link, not the whole showcase's", async () => {
    const good = "https://www.amazon.com/dp/B0GOOD?th=1";
    const net = network(() =>
      json({ matches: { [good]: { url: "https://www.amazon.com/dp/B0GOOD?tag=renovote-20&th=1" }, "https://shop.example/a": null, "https://shop.example/b": { url: 42 }, "https://shop.example/c": { url: "javascript:alert(1)" }, "https://shop.example/d": "https://shop.example/d?ref=x" } }),
    );
    const out = await resolvePublicLinks(
      [owner(good), owner("https://shop.example/a"), owner("https://shop.example/b"), owner("https://shop.example/c"), owner("https://shop.example/d")],
      "renovote",
      { fetch: net.fetch, lookupUrl: LOOKUP },
    );
    expect(out[0]).toEqual({ sourceUrl: "https://www.amazon.com/dp/B0GOOD?tag=renovote-20&th=1", renovoteAffiliate: true });
    for (const [index, url] of ["a", "b", "c", "d"].entries()) {
      expect(out[index + 1], url).toEqual({ sourceUrl: `https://shop.example/${url}`, renovoteAffiliate: false });
    }
  });

  it("ignores extra fields and a match for a URL it wasn't asked about", async () => {
    const asked = "https://www.amazon.com/dp/B0ASKED";
    const net = network(() => json({ version: 2, matches: { [asked]: { url: "https://www.amazon.com/dp/B0ASKED?tag=renovote-20", retailer: "Amazon", extra: true }, "https://elsewhere.example/x": { url: "https://evil.example/" } } }));
    const [link] = await resolvePublicLinks([owner(asked)], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(link).toEqual({ sourceUrl: "https://www.amazon.com/dp/B0ASKED?tag=renovote-20", renovoteAffiliate: true });
    // The unsolicited entry can't be used by any other product.
    const other = await resolvePublicLinks([owner("https://elsewhere.example/y")], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(other[0].sourceUrl).toBe("https://elsewhere.example/y");
  });

  it("remembers answers: hits for an hour, misses for ten minutes, failures for a minute", async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const hitNet = network(() => json({ matches: { [AMAZON_CLEAN]: { url: "https://www.amazon.com/dp/B0AFFILIATE?tag=renovote-20" } } }));
    const deps = { lookupUrl: LOOKUP, now };

    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: hitNet.fetch });
    clock += 59 * 60 * 1000;
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: hitNet.fetch });
    expect(hitNet.calls).toHaveLength(1); // still cached
    clock += 2 * 60 * 1000;
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: hitNet.fetch });
    expect(hitNet.calls).toHaveLength(2); // an hour on: asked again

    clearAffiliateCaches();
    const missNet = network(() => json({ matches: {} }));
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: missNet.fetch });
    clock += 9 * 60 * 1000;
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: missNet.fetch });
    expect(missNet.calls).toHaveLength(1);
    clock += 2 * 60 * 1000;
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: missNet.fetch });
    expect(missNet.calls).toHaveLength(2);

    clearAffiliateCaches();
    const downNet = network(() => new Response("down", { status: 503 }));
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: downNet.fetch });
    clock += 30 * 1000;
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: downNet.fetch });
    expect(downNet.calls).toHaveLength(1); // not hammered while it's down
    clock += 40 * 1000;
    await resolvePublicLinks([owner(AMAZON)], "renovote", { ...deps, fetch: downNet.fetch });
    expect(downNet.calls).toHaveLength(2);
  });
});

describe("short links", () => {
  it("expands a known short link by reading its redirect, then cleans the page it points to", async () => {
    const net = network((call) => (call.url === "https://amzn.to/3abc" ? redirect(AMAZON) : json({ matches: {} })));
    const [link] = await resolvePublicLinks([owner("https://amzn.to/3abc")], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(link).toEqual({ sourceUrl: AMAZON_CLEAN, renovoteAffiliate: false });
    const shortFetch = net.calls.find((call) => call.url === "https://amzn.to/3abc");
    expect(shortFetch).toMatchObject({ method: "GET", redirect: "manual" });
    expect(net.calls.find((call) => call.method === "POST")?.body).toEqual({ urls: [AMAZON_CLEAN] });
  });

  it("never requests the destination, so a short link can't point the server at an address of its choosing", async () => {
    const net = network((call) => (call.url.startsWith("https://bit.ly/") ? redirect("http://169.254.169.254/latest/meta-data/") : json({ matches: {} })));
    await resolvePublicLinks([owner("https://bit.ly/evil")], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    const requested = net.calls.map((call) => call.url);
    expect(requested).toContain("https://bit.ly/evil");
    expect(requested.some((url) => url.includes("169.254"))).toBe(false);
  });

  it("only ever fetches hosts on its fixed list of shorteners", async () => {
    const net = network(() => json({ matches: {} }));
    await resolvePublicLinks(
      [owner("https://evil.example/redirect?aff=1"), owner("http://localhost:8080/admin?aff=1"), owner("https://10.0.0.5/x?aff=1")],
      "renovote",
      { fetch: net.fetch, lookupUrl: LOOKUP },
    );
    expect(net.calls.filter((call) => call.method === "GET")).toEqual([]);
  });

  it("follows a short link that points at another short link, but only a few hops", async () => {
    const net = network((call) => {
      const hop = Number(call.url.match(/hop(\d+)/)?.[1] ?? NaN);
      return Number.isNaN(hop) ? json({ matches: {} }) : redirect(`https://tinyurl.com/hop${hop + 1}`);
    });
    await resolvePublicLinks([owner("https://tinyurl.com/hop1")], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
    expect(net.calls.filter((call) => call.method === "GET")).toHaveLength(3);
  });

  it("uses the link as saved when the short link can't be read", async () => {
    for (const failure of [() => Promise.reject(new TypeError("fetch failed")), () => new Response("ok", { status: 200 }), () => new Response(null, { status: 302 })]) {
      clearAffiliateCaches();
      const net = network((call) => (call.method === "GET" ? failure() : json({ matches: {} })));
      const [link] = await resolvePublicLinks([owner("https://amzn.to/3abc")], "renovote", { fetch: net.fetch, lookupUrl: LOOKUP });
      expect(link).toEqual({ sourceUrl: "https://amzn.to/3abc", renovoteAffiliate: false });
    }
  });
});
