import { useState } from "react";
import type { FeaturedItem } from "@contracts/models";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export function ProductPriceEditor({ item }: { item: FeaturedItem }) {
  const [observed, setObserved] = useState(item.observedPrice ?? "");
  const [purchased, setPurchased] = useState(item.purchasedPrice ?? "");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  return <div className="space-y-2 rounded-md border p-3"><p className="text-sm font-medium">{item.name} ({item.currency})</p><div className="flex flex-wrap items-end gap-2"><label className="flex-1 text-xs">Observed price<Input type="number" min="0" step="0.01" value={observed} onChange={(event) => setObserved(event.target.value)} /></label><label className="flex-1 text-xs">Purchased price<Input type="number" min="0" step="0.01" value={purchased} onChange={(event) => setPurchased(event.target.value)} /></label><Button type="button" disabled={saving} onClick={async () => {
    setSaving(true);
    try {
      await apiRequest("PATCH", `/api/featured-items/${item.id}`, { observedPrice: observed || null, purchasedPrice: purchased || null });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Product prices saved" });
    } catch { toast({ title: "Could not save product prices", variant: "destructive" }); }
    finally { setSaving(false); }
  }}>Save prices</Button></div></div>;
}
