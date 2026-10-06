# Affiliate lookup: what renovote.com needs to build

This is a brief for whoever builds the renovote.com side. Every RenoVote workspace on the free plan calls one endpoint on renovote.com to ask: **"do we have our own affiliate link for this product?"** The RenoVote side is built and tested; this document is the contract it expects.

**This version replaces any earlier one.** The lookup is now asynchronous: RenoVote never waits for it, it asks in the background, and it expects renovote.com to answer within 25 seconds, with a "still working" answer allowed.

## Why this exists

On the free plan, RenoVote controls affiliate revenue. When a visitor opens a customer's public showcase, every product link on it is handled like this (code: `server/services/affiliate-links.ts` in the RenoVote repo):

1. The owner's saved link is never changed.
2. Short links (amzn.to, a.co, bit.ly, ...) are expanded, and any affiliate credit the owner had on the link is removed, leaving a plain product URL.
3. **That plain product URL is sent to renovote.com.** This applies to **every** product link on the free plan, not only ones that had affiliate credit, because the goal is to put RenoVote's affiliate link on any product where we have one.
4. If renovote.com has a link, visitors are sent there and the card says "RenoVote may earn commissions or receive payment for featuring this product". If not, visitors get the plain product URL, with no disclosure.

Paid plans and self-hosted installs never call this endpoint.

## How the timing works (important)

**Visitors never wait for renovote.com.** The first visitor to a showcase always gets the plain link at once. RenoVote asks renovote.com in the background, stores the answer, and later visitors get the partner link if there is one. So a slow lookup costs a little revenue, never a slow page.

**Each request may take up to 25 seconds.** That limit exists because RenoVote runs on Cloudflare Workers in production, which keep background work alive for only about 30 seconds after a response is sent. renovote.com must answer within 25 seconds. A request still open at 25 seconds is abandoned and counted as a failure.

**If working out the answer takes longer than that, answer `pending`.** Start the work on your side, reply right away listing the products you haven't finished, and keep working. RenoVote asks again later with the same URLs, and by then your stored result is the answer. This means **the lookup must be idempotent: asking again about a product you're already resolving (or have resolved) must be cheap and must never start duplicate work.** Think of it as "first ask starts the job, later asks collect the result".

If you can always answer within a few seconds, you never need `pending`.

### When RenoVote asks again

For each product, RenoVote keeps a record and an "ask again at" time:

| Situation | Asks again |
|---|---|
| You answered `pending`, or the request failed or timed out | after **1 min**, then **5 min**, **15 min**, **1 hour**, **3 hours** (five attempts) |
| Five attempts without an answer | rests for **6 hours**, then starts the five again |
| You answered with no match | after **6 hours** (so a new partnership is picked up within hours) |
| You answered with a match | after **24 hours**, to re-confirm it (the old link keeps being served meanwhile, and keeps being served if re-confirmation fails) |

A re-ask happens when someone views a showcase containing that product after the time has passed, and also from a periodic sweep (every minute on Node; on Cloudflare only if a cron trigger is configured), so it doesn't depend on traffic. Several workspaces can ask about the same product, each on its own schedule.

## The endpoint

```
POST https://renovote.com/api/affiliate/lookup
Content-Type: application/json
Authorization: Bearer <token>        (only when RenoVote is configured with RENOVOTE_AFFILIATE_LOOKUP_TOKEN)
```

Request:

```json
{ "urls": ["https://www.amazon.com/dp/B000AFF?th=1", "https://small-shop.example/item/4", "https://hard-to-match.example/x"] }
```

Response, `200 OK`:

```json
{
  "matches": {
    "https://www.amazon.com/dp/B000AFF?th=1": { "url": "https://www.amazon.com/dp/B000AFF?tag=renovote-20&th=1" }
  },
  "pending": ["https://hard-to-match.example/x"]
}
```

Each URL in the request ends up in exactly one of three states:

- **In `matches`:** you have a RenoVote affiliate link; `url` is the link to show.
- **In `pending`:** you've started on it but can't answer yet. RenoVote shows the plain link and asks again per the schedule above. `pending` may be omitted when empty.
- **In neither:** definitively no RenoVote link for this product. (Don't return `null`, an empty object, or the same URL back.)

### Rules the app depends on

- **`matches` and `pending` use the exact string that was sent.** Echo it byte for byte. Normalize internally for matching only.
- Always answer `200` for a well-formed request. An empty `urls` array returns `{"matches":{}}`.
- `400` for a body that isn't `{ "urls": string[] }`. RenoVote never sends more than **100 URLs per request** (it splits larger showcases, and sends the batches at the same time); you may reject more with `400`.
- **Each match is judged on its own.** An entry that isn't `{ "url": "<http(s) URL, 2048 characters or fewer>" }` is ignored and that product gets the plain link; it doesn't affect the others. Entries for URLs that weren't in the request are never used. Only a response that isn't `{ "matches": { ... } }` at all is treated as a failure.
- Unknown extra fields are ignored, so you can add fields (for example `retailer`) later without coordinating.
- **A `5xx`, `429`, a timeout, or a response that isn't the shape above counts as a failed attempt** and is retried per the schedule. It never breaks a showcase, but it does cost RenoVote revenue, so availability matters. If you rate-limit, `429` is fine; RenoVote backs off.

### Load to expect

Traffic scales with the number of free workspaces and products, not with page views: one batched request per workspace per due time, from many instances at once. A deploy that restarts many instances makes them all ask again at once, so plan for bursts. Please apply per-IP and per-token rate limiting with generous limits.

## Matching: what to build

The input URLs are already cleaned by RenoVote: the owner's affiliate parameters (Amazon `tag`, `aff`, `irclickid`, `cjevent`, ...) are removed and redirect wrappers (Awin, LinkSynergy, ...) are replaced by the product page. They can still contain **other** query parameters (`th=1`, `color=red`, `utm_source=...`, session junk), mixed-case hosts, `www.`/`m.` variants, and trailing slashes.

So the lookup must **identify the product**, not string-match the URL:

1. Parse and normalize (lowercase host, drop `www.`/`m.`, ignore irrelevant parameters, tolerate trailing slashes and fragments).
2. Decide which retailer it is and whether RenoVote has an active affiliate program with them.
3. Build the affiliate link for **that product**, preserving whatever the product needs (variant parameters like Amazon `th`/`psc`, a path, a SKU).

A rules-based start is simpler than a product catalog, for example:

- **Amazon:** match `amazon.<tld>`, `amzn.*`; extract the ASIN from `/dp/<ASIN>` or `/gp/product/<ASIN>`; return the same marketplace's URL with RenoVote's tag **for that marketplace** (a US tag doesn't work on amazon.co.uk).
- **Affiliate-network retailers (Awin, CJ, Rakuten, Impact, ...):** match by retailer domain; return the network's deep link built for RenoVote's publisher id, with the product URL as the destination.
- Anything not covered: no match.

`pending` is for the slow cases, for example if you resolve products against a retailer feed or a network's link-generation API that can take a while. Anything you can decide from the URL alone should be answered immediately.

Safety rules for what you return, because visitors will be sent to it:

- **The returned link must go to the same product** the input pointed to (or the retailer's own page for it). Never return a different product, a search page, a landing page, or another retailer's site.
- Don't return links that interstitial, cloak, or re-wrap the destination through an unrelated redirector. Direct retailer URLs with RenoVote's tracking parameters, or the affiliate network's standard deep link, are what we want.
- Only return a link when the affiliate account for that retailer/marketplace is currently active and permitted to be used this way (see open questions). A wrong tag silently earns nothing; an expired program can get the account flagged.

## Privacy and data handling

- Requests contain **only product URLs from public showcases**. RenoVote sends no user, project, workspace or showcase identifiers, and never the owner's affiliate credit (it is removed before sending). Only items an owner has already made public are ever sent.
- Keep it that way on your side: don't log or store requests together with caller identity beyond what's needed to rate-limit and debug, don't build profiles, set no cookies, and don't fetch the submitted URLs during a lookup.
- Product URLs can contain stray personal parameters (a customer pasted a link with their email in a query string). Don't persist the raw query string of submitted URLs longer than needed for matching and short-lived debugging.
- Treat the bearer token as a shared secret for RenoVote deployments (the app sends it only when configured). The data returned is not sensitive (the links end up public), so the token is for abuse control, not secrecy. It's fine to also serve the endpoint without a token, with stricter IP rate limits.

## What to build, in order

1. `POST /api/affiliate/lookup` as above, with request validation, the `200`/`400`/`429` behavior, and rate limiting. Ship it returning `{"matches":{}}` for everything first; RenoVote already tolerates that and will start working the moment matches appear.
2. Amazon rule (ASIN extraction, per-marketplace tag from configuration).
3. A place to manage programs without a deploy: per retailer, whether it's active, how to build the link, and the credentials (tags, publisher ids). Configuration rather than hard-coded.
4. `pending` support, only if some retailer rules can't be answered within a few seconds: a small store of in-progress and finished results keyed by normalized product URL, so repeat asks are cheap.
5. Basic metrics: requests, URLs per request, matches and pendings per retailer, latency, errors. Don't include caller identity.

## Acceptance checks

RenoVote's side has a test suite using a fake network (`tests/server/affiliate-links.spec.ts`). For yours, these should hold:

| Request `urls` | Response |
|---|---|
| `[]` | `{"matches":{}}` |
| `["https://www.amazon.com/dp/B000AFF?th=1"]` (Amazon US program active) | `matches` has that exact key, value `{"url":"https://www.amazon.com/dp/B000AFF?tag=renovote-20&th=1"}` |
| `["https://WWW.Amazon.com/dp/B000AFF/?utm_source=x"]` | key echoed exactly as sent, value is the same product with RenoVote's tag |
| `["https://www.amazon.co.uk/dp/B000AFF"]` (no UK program) | `{"matches":{}}` |
| `["https://small-shop.example/item/4"]` | `{"matches":{}}` |
| a product that needs a slow check, first ask | `{"matches":{},"pending":["<that url>"]}` within 25 s, and the work is started |
| the same product, asked again later | the finished result, with no second job started |
| the same product, asked again *while* still working | `pending` again, no duplicate work |
| `["not a url", "javascript:alert(1)", "ftp://x.test/f"]` | `{"matches":{}}` with `200` (not an error) |
| `{"urls": "nope"}` or invalid JSON | `400` |
| 101 URLs | `400` |
| any request | answered in under 25 seconds, or answered `pending` |

## How to test against a real RenoVote instance

Run any RenoVote instance in commercial mode on the free plan and point it at your staging endpoint:

```
DEPLOYMENT_MODE=commercial
PLAN_TIER=free
RENOVOTE_AFFILIATE_LOOKUP_URL=https://<your-staging-host>/api/affiliate/lookup
RENOVOTE_AFFILIATE_LOOKUP_TOKEN=<optional>
RENOVOTE_AFFILIATE_LOOKUP_TIMEOUT_MS=25000        # the default
```

Publish a showcase containing a product link and open it. `GET /api/showcase/<projectId>/featured-items` returns each item with its served `sourceUrl` and a `renovoteAffiliate` flag. The first response has the plain link; after your answer has been stored, the next one has your link and the flag `true`. In the instance's database, the table `affiliate_lookups` shows each product's state (`pending`, `match`, `none`, `failed`), attempt count and next ask time. Use `RENOVOTE_AFFILIATE_LOOKUP_URL=off` to disable the lookup entirely.

## Open questions for RenoVote (decide before launch)

- **Program terms.** Several programs (Amazon Associates in particular) restrict where links may appear, require specific disclosure wording, or prohibit certain uses. RenoVote's card says "RenoVote may earn commissions or receive payment for featuring this product." Someone should confirm each program allows showing its links on customers' public pages this way.
- **Owner terms.** Free-plan owners are told in the editor that a product link may be replaced with a RenoVote partner link, and that their saved link isn't changed. The plan terms / privacy policy should say the same.
- **Token or open?** One shared token for all deployments, per-deployment tokens, or none with IP limits.
- **Freshness.** A partner link is re-confirmed every 24 hours and "no match" every 6 hours. If either is too slow (for example when a program is paused), say so and the schedule can be shortened or a purge mechanism added.
