import type { FeaturedItem } from "@contracts/models";
import type { MouseEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ExternalLink } from "lucide-react";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { cn } from "@/lib/utils";
import { isAffiliateLink } from "@/lib/affiliateLinks";
import "./FeaturedItemCard.css";

interface FeaturedItemCardProps {
  item: FeaturedItem;
  contextLabel?: string;
  showPrice?: boolean;
  compact?: boolean;
}

export function FeaturedItemCard({ item, contextLabel, showPrice = true, compact = false }: FeaturedItemCardProps) {
  const placeholderLink = item.sourceUrl === "#";
  const linkProps = {
    href: item.sourceUrl || undefined,
    target: item.sourceUrl && !placeholderLink ? "_blank" : undefined,
    rel: item.sourceUrl && !placeholderLink ? "noopener noreferrer" : undefined,
    onClick: placeholderLink ? (event: MouseEvent<HTMLAnchorElement>) => event.preventDefault() : undefined,
  };
  // Demo/catalog entries may intentionally use `#` as a safe non-navigating
  // placeholder. Their persisted RenoVote affiliate flag still needs to show
  // the same disclosure as a real affiliate URL.
  const affiliate = item.renovoteAffiliate || isAffiliateLink(item.sourceUrl);
  const content = (
    <>
      {item.imageUrl && (
        <div className={cn("relative overflow-hidden bg-muted", compact ? "min-h-16 w-16 shrink-0 self-stretch rounded-md" : "aspect-[4/3] w-full")}>
          <img src={resolveAssetUrl(item.imageUrl)} alt={item.name} className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105" />
        </div>
      )}
      <div className={cn("featured-link-content min-w-0 flex flex-1 flex-col", compact ? "gap-1" : "gap-3 p-5")}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {contextLabel && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contextLabel}</p>}
            <h3 className={cn("font-semibold leading-tight", compact ? "text-sm" : "text-lg")}>{item.name}</h3>
          </div>
          {item.sourceUrl && <ExternalLink className="shrink-0" aria-hidden="true" />}
        </div>
        {!compact && item.description && <p className="line-clamp-3 text-sm text-muted-foreground">{item.description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          {item.retailerName && <Badge variant="outline">{item.retailerName}</Badge>}
          {showPrice && item.observedPrice != null && <Badge variant="secondary">Observed at ${Number(item.observedPrice).toLocaleString()}</Badge>}
          {showPrice && item.purchasedPrice != null && <Badge variant="outline">Purchased at ${Number(item.purchasedPrice).toLocaleString()}</Badge>}
        </div>
        {affiliate && <p className="border-t border-border/60 pt-1.5 text-[10px] leading-snug text-muted-foreground">{item.renovoteAffiliate ? "RenoVote" : "The project owner"} may earn commissions or receive payment for featuring this product.</p>}
      </div>
    </>
  );

  if (compact) {
    return <a {...linkProps} className={cn("group flex gap-3 rounded-lg border bg-muted/30 p-3 hover-elevate", !item.imageUrl && "featured-link-text-only")} data-testid={`featured-item-${item.id}`}>{content}</a>;
  }

  return (
    <Card className="group h-full overflow-hidden hover-elevate" data-testid={`featured-item-${item.id}`}>
      <a {...linkProps} className="flex h-full flex-col">
        {content}
      </a>
    </Card>
  );
}
