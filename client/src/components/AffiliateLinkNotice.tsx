import { isAffiliateLink } from "@/lib/affiliateLinks";
import type { AffiliateControl } from "@contracts/entitlements";

function isWebLink(value: string): boolean {
  try {
    return /^https?:$/.test(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
}

/**
 * Tells the owner, while they paste a product link, what visitors will see.
 * On the free plan that applies to every product link, not only affiliate ones:
 * RenoVote may show a partner link of its own for any product it has one for.
 * Nothing is shown until the plan is known, so it never promises the wrong thing.
 */
export function AffiliateLinkNotice({ url, control }: { url: string; control: AffiliateControl | undefined }) {
  if (!control || !isWebLink(url)) return null;
  const affiliate = isAffiliateLink(url);
  if (control !== "renovote" && !affiliate) return null;

  const text =
    control !== "renovote"
      ? "This looks like an affiliate link. Your showcase will tell visitors that you may earn commissions from it."
      : affiliate
        ? "This looks like an affiliate link. On the free plan, your affiliate tracking is removed from product links on your public showcase: visitors get the plain product link, or a RenoVote partner link where we have one for the product. Your saved link isn't changed, and upgrading brings your own affiliate links back."
        : "On the free plan, visitors to your public showcase may be sent to a RenoVote partner link for this product, where we have one. Your saved link isn't changed, and upgrading shows your own links as they are.";

  return (
    <p role="note" data-testid="affiliate-link-notice" className="rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
      {text}
    </p>
  );
}
