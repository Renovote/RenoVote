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

const emptyItem = {
  name: "", description: "", sourceUrl: "", imageUrl: "", retailerName: "",
  observedPrice: "", purchasedPrice: "", currency: "USD", isPublic: false,
};

export function IdeaItemsEditor({ ideaId, projectId }: { ideaId: string; projectId: string }) {
  const { data: items = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["/api/projects", projectId, "featured-items"],
  });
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
      currency: item.currency, isPublic: item.isPublic,
    } : { ...emptyItem });
    setError("");
  };
  const save = () => {
    if (!draft.name.trim()) return setError("Enter an item name.");
    if ([draft.observedPrice, draft.purchasedPrice].some(price => price !== "" && (!Number.isFinite(Number(price)) || Number(price) < 0))) {
      return setError("Prices must be nonnegative numbers.");
    }
    if (!/^[A-Za-z]{3}$/.test(draft.currency)) return setError("Enter a three-letter currency code.");
    setError("");
    mutation.mutate({
      method: editingId ? "PATCH" : "POST", itemId: editingId ?? undefined,
      body: {
        ...draft, name: draft.name.trim(), currency: draft.currency.toUpperCase(),
        observedPrice: draft.observedPrice || null, purchasedPrice: draft.purchasedPrice || null,
      },
    });
  };
  return (
    <section aria-label="Idea items" className="flex flex-col gap-3" onKeyDown={event => {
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
      {editingId !== undefined ? <div className="flex flex-col gap-3">
        {([
          ["name", "Name"], ["sourceUrl", "Product link"], ["imageUrl", "Image URL"],
          ["retailerName", "Retailer"], ["observedPrice", "Estimated price"],
          ["purchasedPrice", "Paid price"], ["currency", "Currency"],
        ] as const).map(([field, label]) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={`${ideaId}-item-${field}`}>{label}</Label>
            <Input id={`${ideaId}-item-${field}`} type={field.endsWith("Price") ? "number" : "text"} min={field.endsWith("Price") ? "0" : undefined} step={field.endsWith("Price") ? "0.01" : undefined} value={draft[field]} onChange={event => setDraft({ ...draft, [field]: event.target.value })} />
          </div>
        ))}
        <Label htmlFor={`${ideaId}-item-description`}>Item description</Label>
        <Textarea id={`${ideaId}-item-description`} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} />
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${ideaId}-item-public`}>Public item</Label>
          <Switch id={`${ideaId}-item-public`} checked={draft.isPublic} onCheckedChange={isPublic => setDraft({ ...draft, isPublic })} />
        </div>
        <div className="flex gap-2">
          <Button type="button" disabled={mutation.isPending} onClick={save}>Save item</Button>
          <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => { setEditingId(undefined); setError(""); }}>Cancel item edit</Button>
        </div>
      </div> : <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => beginEditing()}>Add item</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
