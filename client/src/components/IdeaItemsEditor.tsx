import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { FeaturedItem } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { FeaturedItemCard } from "./FeaturedItemCard";
import { AffiliateLinkNotice } from "./AffiliateLinkNotice";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PURCHASE_STATUSES, PURCHASE_STATUS_LABELS, type PurchaseStatus } from "@contracts/purchases";

const emptyBuying = {
  purchaseStatus: "considering" as PurchaseStatus, leadTimeDays: "", dimensions: "", finish: "", material: "",
  warrantyNote: "", returnPolicy: "", batchNote: "", spareQuantity: "", receiptUrl: "",
};
const emptyItem = {
  name: "", description: "", sourceUrl: "", imageUrl: "", retailerName: "",
  observedPrice: "", purchasedPrice: "", isPublic: false, ...emptyBuying,
};
const BUYING_TEXT_FIELDS = [
  ["dimensions", "Dimensions"], ["finish", "Finish or colour"], ["material", "Material"],
  ["warrantyNote", "Warranty"], ["returnPolicy", "Return policy"], ["batchNote", "Batch or lot"], ["receiptUrl", "Receipt link"],
] as const;

export function IdeaItemsEditor({ ideaId, projectId }: { ideaId: string; projectId: string }) {
  const { data: items = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["/api/projects", projectId, "featured-items"],
  });
  const { data: features } = useShowcaseFeatures();
  const [editingId, setEditingId] = useState<string | null | undefined>();
  const [draft, setDraft] = useState(emptyItem);
  const [error, setError] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: async ({ method, itemId, body }: { method: string; itemId?: string; body?: unknown }) => {
      await apiRequest(method, itemId ? `/api/featured-items/${itemId}` : `/api/ideas/${ideaId}/featured-items`, body);
    },
    onSuccess: async (_, operation) => {
      if (operation.method === "DELETE") setRemovingId(null);
      else if (operation.method === "POST") setEditingId(undefined);
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "featured-items"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "budget-summary"] });
    },
    onError: (failure: Error) => setError(failure.message),
  });
  const beginEditing = (item?: FeaturedItem) => {
    setEditingId(item?.id ?? null);
    setDraft(item ? {
      name: item.name, description: item.description ?? "", sourceUrl: item.sourceUrl ?? "",
      imageUrl: item.imageUrl ?? "", retailerName: item.retailerName ?? "",
      observedPrice: item.observedPrice ?? "", purchasedPrice: item.purchasedPrice ?? "",
      isPublic: item.isPublic,
      purchaseStatus: (item.purchaseStatus as PurchaseStatus) ?? "considering",
      leadTimeDays: item.leadTimeDays == null ? "" : String(item.leadTimeDays),
      dimensions: item.dimensions ?? "", finish: item.finish ?? "", material: item.material ?? "",
      warrantyNote: item.warrantyNote ?? "", returnPolicy: item.returnPolicy ?? "", batchNote: item.batchNote ?? "",
      spareQuantity: item.spareQuantity == null ? "" : String(item.spareQuantity), receiptUrl: item.receiptUrl ?? "",
    } : { ...emptyItem });
    setError("");
  };
  const save = () => {
    if (!draft.name.trim()) return setError("Enter an item name.");
    if ([draft.observedPrice, draft.purchasedPrice].some(price => price !== "" && (!Number.isFinite(Number(price)) || Number(price) < 0))) {
      return setError("Prices must be nonnegative numbers.");
    }
    const wholeNumber = (value: string) => value.trim() === "" ? null : Number(value);
    if ([draft.leadTimeDays, draft.spareQuantity].some(value => { const n = wholeNumber(value); return n !== null && (!Number.isInteger(n) || n < 0); })) {
      return setError("Lead time and spares must be whole numbers, zero or more.");
    }
    setError("");
    const { leadTimeDays, spareQuantity, ...rest } = draft;
    mutation.mutate({
      method: editingId ? "PATCH" : "POST", itemId: editingId ?? undefined,
      body: {
        ...rest, name: draft.name.trim(),
        observedPrice: draft.observedPrice || null, purchasedPrice: draft.purchasedPrice || null,
        leadTimeDays: wholeNumber(leadTimeDays), spareQuantity: wholeNumber(spareQuantity),
        ...Object.fromEntries(BUYING_TEXT_FIELDS.map(([field]) => [field, draft[field].trim() || null])),
      },
    });
  };
  return (
    <section aria-label="Idea items" className="flex flex-col gap-2" onKeyDown={event => {
      if (editingId === undefined || event.defaultPrevented) return;
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        if (!mutation.isPending) save();
      }
    }}>
      {items.filter(item => item.ideaId === ideaId).map(item => (
        <div key={item.id} className="flex flex-col gap-2">
          <FeaturedItemCard item={item} compact onUpdate={body => mutation.mutateAsync({ method: "PATCH", itemId: item.id, body })} onDelete={() => { setError(""); setRemovingId(item.id); }} />
          <div className="flex flex-wrap gap-2">
            {removingId === item.id ? <>
              <Button type="button" variant="destructive" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ method: "DELETE", itemId: item.id })}>Confirm removal</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setRemovingId(null)}>Keep item</Button>
            </> : null}
          </div>
        </div>
      ))}
      {editingId !== undefined ? <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-2.5">
        <div className="grid grid-cols-2 gap-2">
          {([
            ["name", "Name"], ["sourceUrl", "Product link"], ["imageUrl", "Image URL"],
            ["retailerName", "Retailer"], ["observedPrice", "MSRP"],
            ["purchasedPrice", "Paid price"],
          ] as const).map(([field, label]) => (
            <div key={field} className="flex flex-col gap-1">
              <Label htmlFor={`${ideaId}-item-${field}`} className="text-xs">{label}</Label>
              <Input id={`${ideaId}-item-${field}`} className="h-8 px-2 py-1 text-sm" type={field.endsWith("Price") ? "number" : "text"} min={field.endsWith("Price") ? "0" : undefined} step={field.endsWith("Price") ? "0.01" : undefined} value={draft[field]} onChange={event => setDraft({ ...draft, [field]: event.target.value })} />
            </div>
          ))}
        </div>
        <AffiliateLinkNotice url={draft.sourceUrl} control={features?.affiliateControl} />
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${ideaId}-item-description`} className="text-xs">Item description</Label>
          <Textarea id={`${ideaId}-item-description`} rows={2} className="min-h-0 px-2 py-1.5 text-sm" value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} />
        </div>
        <details className="rounded-md border bg-background p-2">
          <summary className="min-h-8 cursor-pointer text-sm font-medium">Buying details (private)</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ideaId}-item-status`} className="text-xs">Status</Label>
              <Select value={draft.purchaseStatus} onValueChange={value => setDraft({ ...draft, purchaseStatus: value as PurchaseStatus })}>
                <SelectTrigger id={`${ideaId}-item-status`} className="h-8 px-2 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{PURCHASE_STATUSES.map(status => <SelectItem key={status} value={status}>{PURCHASE_STATUS_LABELS[status]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ideaId}-item-leadTimeDays`} className="text-xs">Lead time (days)</Label>
              <Input id={`${ideaId}-item-leadTimeDays`} className="h-8 px-2 py-1 text-sm" inputMode="numeric" value={draft.leadTimeDays} onChange={event => setDraft({ ...draft, leadTimeDays: event.target.value })} />
            </div>
            {BUYING_TEXT_FIELDS.map(([field, label]) => (
              <div key={field} className="flex flex-col gap-1">
                <Label htmlFor={`${ideaId}-item-${field}`} className="text-xs">{label}</Label>
                <Input id={`${ideaId}-item-${field}`} className="h-8 px-2 py-1 text-sm" value={draft[field]} onChange={event => setDraft({ ...draft, [field]: event.target.value })} />
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ideaId}-item-spareQuantity`} className="text-xs">Spares to keep</Label>
              <Input id={`${ideaId}-item-spareQuantity`} className="h-8 px-2 py-1 text-sm" inputMode="numeric" value={draft.spareQuantity} onChange={event => setDraft({ ...draft, spareQuantity: event.target.value })} />
            </div>
          </div>
        </details>
        <label className="flex items-center gap-1.5 text-sm"><Switch id={`${ideaId}-item-public`} checked={draft.isPublic} onCheckedChange={isPublic => setDraft({ ...draft, isPublic })} />Public item</label>
        <div className="flex gap-1.5">
          <Button type="button" size="sm" className="h-7 px-2.5 text-xs" disabled={mutation.isPending} onClick={save}>Save item</Button>
          <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" disabled={mutation.isPending} onClick={() => { setEditingId(undefined); setError(""); }}>Cancel item edit</Button>
        </div>
      </div> : <Button type="button" variant="outline" size="sm" disabled={mutation.isPending} onClick={() => beginEditing()}>Add item</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
