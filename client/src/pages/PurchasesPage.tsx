import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, ExternalLink, ShoppingCart } from "lucide-react";
import { useProject } from "@/contexts/ProjectContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { CandidateThumb } from "@/components/decisions/CandidateThumb";
import { ensureArray } from "@/lib/utils";
import { PURCHASE_STATUSES, PURCHASE_STATUS_LABELS, type PurchaseListItem, type PurchaseStatus } from "@contracts/purchases";

const TABS = [
  { id: "to-order", label: "To order", statuses: ["considering", "chosen"] as PurchaseStatus[] },
  { id: "ordered", label: "Ordered", statuses: ["ordered"] as PurchaseStatus[] },
  { id: "delivered", label: "Delivered", statuses: ["delivered"] as PurchaseStatus[] },
  { id: "installed", label: "Installed", statuses: ["installed"] as PurchaseStatus[] },
];

const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const money = (value: string | null, currency: string) =>
  value == null || Number(value) === 0 ? null : new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(value));

function PurchaseRow({ item, projectId }: { item: PurchaseListItem; projectId: string }) {
  const { toast } = useToast();
  const move = useMutation({
    mutationFn: (purchaseStatus: PurchaseStatus) => apiRequest("PATCH", `/api/featured-items/${item.id}`, { purchaseStatus }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "featured-items"] });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: "Couldn't update the product", description: error.message }),
  });
  const price = money(item.purchasedPrice, item.currency) ?? money(item.observedPrice, item.currency);
  const specs = [item.dimensions, item.finish, item.material].filter(Boolean).join(" · ");

  return (
    <Card data-testid={`purchase-${item.id}`}>
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded"><CandidateThumb imageUrls={item.imageUrl ? [item.imageUrl] : null} title={item.name} /></div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{item.name}</h3>
            {item.urgency === "overdue" && <Badge variant="destructive" data-testid={`urgency-${item.id}`}><AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />Order now</Badge>}
            {item.urgency === "soon" && <Badge data-testid={`urgency-${item.id}`}>Order soon</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            For {item.ideaTitle}{item.taskName ? ` · ${item.taskName}` : ""}{price ? ` · ${price}` : ""}{item.retailerName ? ` · ${item.retailerName}` : ""}
          </p>
          {specs && <p className="text-sm text-muted-foreground">{specs}</p>}
          {item.orderBy && (
            <p className="flex items-center gap-1 text-sm" data-testid={`order-by-${item.id}`}>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              Order by {day.format(new Date(item.orderBy))}
              <span className="text-muted-foreground">({item.leadTimeDays} day lead time{item.taskStart ? `, work starts ${day.format(new Date(item.taskStart))}` : ""})</span>
            </p>
          )}
          {!item.orderBy && item.leadTimeDays != null && item.purchaseStatus !== "ordered" && item.purchaseStatus !== "delivered" && item.purchaseStatus !== "installed" && (
            <p className="text-sm text-muted-foreground">{item.leadTimeDays} day lead time. Add the idea to a task with a start date to see when to order.</p>
          )}
          {item.deliveredAt && <p className="text-sm text-muted-foreground">Delivered {day.format(new Date(item.deliveredAt))}</p>}
          {item.sourceUrl && item.sourceUrl !== "#" && (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center gap-1 text-sm underline">
              Product page<ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
        <div className="sm:w-44">
          <Select value={item.purchaseStatus} onValueChange={(value) => move.mutate(value as PurchaseStatus)} disabled={move.isPending}>
            <SelectTrigger aria-label={`Status of ${item.name}`} className="h-11" data-testid={`status-${item.id}`}><SelectValue /></SelectTrigger>
            <SelectContent>{PURCHASE_STATUSES.map((status) => <SelectItem key={status} value={status}>{PURCHASE_STATUS_LABELS[status]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}

export default function PurchasesPage() {
  const { currentProject, isLoading: loadingProjects } = useProject();
  const [tab, setTab] = useState("to-order");
  const { data, isLoading } = useQuery<PurchaseListItem[]>({
    queryKey: ["/api/projects", currentProject?.id, "purchases"],
    enabled: !!currentProject,
  });
  const items = ensureArray(data);
  const shown = items
    .filter((item) => TABS.find((entry) => entry.id === tab)!.statuses.includes(item.purchaseStatus))
    // What to order first comes first; items with no deadline follow.
    .sort((a, b) => (a.orderBy ?? "9999").localeCompare(b.orderBy ?? "9999") || a.name.localeCompare(b.name));
  const urgent = items.filter((item) => item.urgency === "overdue").length;

  return (
    <div className="journal-page">
      <div className="journal-heading">
        <div>
          <p className="eyebrow">BUY SLOWLY</p>
          <h1>Purchases</h1>
          <p>Every product, from "considering" to "installed", and the latest day to order each one so it arrives before the work starts.</p>
        </div>
      </div>

      {urgent > 0 && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" data-testid="urgent-banner">
          {urgent} {urgent === 1 ? "product needs" : "products need"} ordering now to arrive in time.
        </p>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap">
          {TABS.map((entry) => (
            <TabsTrigger key={entry.id} value={entry.id} className="min-h-11" data-testid={`tab-${entry.id}`}>
              {entry.label} ({items.filter((item) => entry.statuses.includes(item.purchaseStatus)).length})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {loadingProjects || isLoading ? (
        <div className="space-y-3"><Skeleton className="h-24 w-full rounded-lg" /><Skeleton className="h-24 w-full rounded-lg" /></div>
      ) : shown.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
            <ShoppingCart className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {items.length === 0 ? "No products yet. Add products to an idea and they appear here." : "Nothing here right now."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">{shown.map((item) => <PurchaseRow key={item.id} item={item} projectId={currentProject!.id} />)}</div>
      )}
    </div>
  );
}
