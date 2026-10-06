import { unwrapUrl, unwrapAmazonAffiliate, unwrapAwin, unwrapCjNetwork, unwrapEbayRover, unwrapLinksynergy, unwrapShareasale, unwrapSkimlinks, unwrapViglink, unwrapTradedoubler, unwrapPxf, unwrapDigidip, unwrapGeoriot, unwrapNarrativ, unwrapPartnerAds, unwrapEffiliation, unwrapValuecommerce, unwrapRedirectingat } from "urlpurify";

// Shared by the client (to tell owners and visitors) and the server (to strip
// links on plans where RenoVote controls affiliate revenue).

const UNWRAPPERS = [unwrapAmazonAffiliate, unwrapAwin, unwrapCjNetwork, unwrapEbayRover, unwrapLinksynergy, unwrapShareasale, unwrapSkimlinks, unwrapViglink, unwrapTradedoubler, unwrapPxf, unwrapDigidip, unwrapGeoriot, unwrapNarrativ, unwrapPartnerAds, unwrapEffiliation, unwrapValuecommerce, unwrapRedirectingat];

// Parameters that exist only to credit a commission, on any site.
const NETWORK_PARAMS = /^(aff|affid|affiliate|affiliate_id|aff_id|irclickid|clickid|cjevent|awc|ranmid|raneaid|rancid)$/i;
// `tag` is an ordinary word elsewhere (?tag=blue), so it only counts on Amazon,
// where it carries the Associates id; the other three are Amazon's link-building extras.
const AMAZON_HOST = /(^|\.)(amazon\.[a-z.]{2,}|amzn\.[a-z]{2,}|a\.co)$/i;
const AMAZON_TAG = /^tag$/i;
const AMAZON_EXTRAS = /^(linkCode|linkId|ascsubtag)$/i;

const MAX_UNWRAP_DEPTH = 3;

function parseWebUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function unwrapped(value: string): string | null {
  try {
    return unwrapUrl(value, UNWRAPPERS) ?? null;
  } catch {
    return null;
  }
}

/** True when the link carries someone's affiliate credit. Never changes or returns the link. */
export function isAffiliateLink(value: string | null | undefined): boolean {
  if (!value) return false;
  if (unwrapped(value.trim())) return true;
  const url = parseWebUrl(value);
  if (!url) return false;
  const amazon = AMAZON_HOST.test(url.hostname);
  return [...url.searchParams.keys()].some((key) => NETWORK_PARAMS.test(key) || (amazon && AMAZON_TAG.test(key)));
}

/**
 * The same link without anyone's affiliate credit: network redirect wrappers are
 * replaced by the product page they point to, and commission parameters are
 * dropped. Everything else (path, other parameters, fragment) is left alone.
 * A link with nothing to strip, or that isn't a web URL, comes back exactly as given.
 */
export function stripAffiliate(value: string, depth = 0): string {
  const url = parseWebUrl(value);
  if (!url) return value;
  if (depth < MAX_UNWRAP_DEPTH) {
    const inner = unwrapped(value.trim());
    if (inner && inner !== value.trim()) return stripAffiliate(inner, depth + 1);
  }
  const amazon = AMAZON_HOST.test(url.hostname);
  let removed = false;
  for (const key of [...url.searchParams.keys()]) {
    if (NETWORK_PARAMS.test(key) || (amazon && (AMAZON_TAG.test(key) || AMAZON_EXTRAS.test(key)))) {
      url.searchParams.delete(key);
      removed = true;
    }
  }
  return removed ? url.toString() : value;
}
