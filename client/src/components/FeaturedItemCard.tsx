import type { FeaturedItem } from "@contracts/models";
import type { MouseEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ExternalLink, Trash2 } from "lucide-react";
import { InlineProjectField } from "./InlineProjectField";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { cn } from "@/lib/utils";
import { isAffiliateLink } from "@/lib/affiliateLinks";
import "./FeaturedItemCard.css";

interface FeaturedItemCardProps {
  item: FeaturedItem;
  contextLabel?: string;
  showPrice?: boolean;
  compact?: boolean;
  onUpdate?: (changes: Partial<FeaturedItem>) => Promise<unknown>;
  onDelete?: () => void;
}

export function FeaturedItemCard({ item, contextLabel, showPrice = true, compact = false, onUpdate, onDelete }: FeaturedItemCardProps) {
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
            <h3 className={cn("font-semibold leading-tight", compact ? "text-sm" : "text-lg")}>{onUpdate ? <InlineProjectField label="Item name" value={item.name} required onSave={name => onUpdate({ name: name.trim() })}>{item.name}</InlineProjectField> : item.name}</h3>
          </div>
          {item.sourceUrl && (onUpdate ? <a {...linkProps} aria-label={`Open ${item.name} product link`}><ExternalLink className="shrink-0" /></a> : <ExternalLink className="shrink-0" aria-hidden="true" />)}
        </div>
        {onUpdate ? <InlineProjectField label="Item description" value={item.description ?? ""} multiline onSave={description => onUpdate({ description })}>{item.description || "Add description"}</InlineProjectField> : !compact && item.description && <p className="line-clamp-3 text-sm text-muted-foreground">{item.description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          {onUpdate ? <InlineProjectField label="Item retailer" value={item.retailerName ?? ""} onSave={retailerName => onUpdate({ retailerName })}>{item.retailerName || "Add retailer"}</InlineProjectField> : item.retailerName && <Badge variant="outline">{item.retailerName}</Badge>}
          {showPrice && (onUpdate ? <>
            {(["observedPrice", "purchasedPrice"] as const).map(field => <InlineProjectField key={field} label={field === "observedPrice" ? "Estimated price" : "Paid price"} inputType="number" value={item[field] ?? ""} onSave={price => {
              if (price !== "" && (!Number.isFinite(Number(price)) || Number(price) < 0)) return Promise.reject(new Error("Invalid price"));
              return onUpdate({ [field]: price || null });
            }}><Badge variant={field === "observedPrice" ? "secondary" : "outline"}>{field === "observedPrice" ? "Estimated" : "Paid"} · {item[field] == null ? "Add price" : `${item.currency} ${Number(item[field]).toLocaleString()}`}</Badge></InlineProjectField>)}
          </> : <>
            {item.observedPrice != null && <Badge variant="secondary">Observed at ${Number(item.observedPrice).toLocaleString()}</Badge>}
            {item.purchasedPrice != null && <Badge variant="outline">Purchased at ${Number(item.purchasedPrice).toLocaleString()}</Badge>}
          </>)}
        </div>
        {onUpdate && <>
          <InlineProjectField label="Product link" value={item.sourceUrl ?? ""} onSave={sourceUrl => onUpdate({ sourceUrl })}>Product link · {item.sourceUrl ? "Set" : "Add"}</InlineProjectField>
          <InlineProjectField label="Item image URL" value={item.imageUrl ?? ""} onSave={imageUrl => onUpdate({ imageUrl })}>Image · {item.imageUrl ? "Set" : "Add"}</InlineProjectField>
          <InlineProjectField label="Item currency" value={item.currency} onSave={currency => /^[a-z]{3}$/i.test(currency) ? onUpdate({ currency: currency.toUpperCase() }) : Promise.reject(new Error("Invalid currency"))}>{item.currency}</InlineProjectField>
          <label className="flex items-center gap-2"><Badge variant={item.isPublic ? "default" : "secondary"}>{item.isPublic ? "Public" : "Private"}</Badge><Switch checked={item.isPublic} onCheckedChange={isPublic => { void onUpdate({ isPublic }).catch(() => {}); }} /></label>
        </>}
        {affiliate && <p className="border-t border-border/60 pt-1.5 text-[10px] leading-snug text-muted-foreground">{item.renovoteAffiliate ? "RenoVote" : "The project owner"} may earn commissions or receive payment for featuring this product.</p>}
      </div>
    </>
  );

  if (onUpdate) return <div className="group relative flex flex-col gap-3 rounded-lg border bg-muted/30 p-3" data-testid={`featured-item-${item.id}`}>
    {onDelete && <div className="absolute right-2 top-2 z-10"><Button type="button" variant="ghost" size="icon" aria-label={`Remove ${item.name}`} onClick={onDelete}><Trash2 /></Button></div>}
    <div className="flex gap-3">{content}</div>
  </div>;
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
