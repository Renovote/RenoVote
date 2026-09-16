import { unwrapUrl, unwrapAmazonAffiliate, unwrapAwin, unwrapCjNetwork, unwrapEbayRover, unwrapLinksynergy, unwrapShareasale, unwrapSkimlinks, unwrapViglink, unwrapTradedoubler, unwrapPxf, unwrapDigidip, unwrapGeoriot, unwrapNarrativ, unwrapPartnerAds, unwrapEffiliation, unwrapValuecommerce, unwrapRedirectingat } from "urlpurify";

// Use unwrappers as detectors only. Never return or persist the unwrapped URL.
export function isAffiliateLink(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    if (unwrapUrl(value, [unwrapAmazonAffiliate, unwrapAwin, unwrapCjNetwork, unwrapEbayRover, unwrapLinksynergy, unwrapShareasale, unwrapSkimlinks, unwrapViglink, unwrapTradedoubler, unwrapPxf, unwrapDigidip, unwrapGeoriot, unwrapNarrativ, unwrapPartnerAds, unwrapEffiliation, unwrapValuecommerce, unwrapRedirectingat])) return true;
    const url = new URL(value);
    return [...url.searchParams.keys()].some((key) => /^(tag|aff|affid|affiliate|affiliate_id|aff_id|irclickid|clickid|cjevent|awc|ranmid|raneaid|rancid)$/i.test(key));
  } catch { return false; }
}
