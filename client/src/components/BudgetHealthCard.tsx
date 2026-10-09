import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatCurrency } from "@/lib/currency";
import type { BudgetHealth } from "@contracts/budget";

interface BudgetHealthCardProps {
  projectId: string;
  currency: string;
  /** Changes whenever the budget behind this card does, so the card refreshes with it. */
  version: string | undefined;
  canEdit?: boolean;
}

const STATUS_TEXT = { ok: "Plenty left", low: "Running low", exhausted: "Used up" } as const;

/** Where the budget is drifting while there is still room to adjust, and the contingency held apart from it. */
export function BudgetHealthCard({ projectId, currency, version, canEdit = true }: BudgetHealthCardProps) {
  const { toast } = useToast();
  const { data: health } = useQuery<BudgetHealth>({
    queryKey: ["/api/projects", projectId, "budget-health", version],
    queryFn: async () => (await apiRequest("GET", `/api/projects/${projectId}/budget-health`)).json(),
    enabled: !!projectId,
  });
  const [percent, setPercent] = useState("");
  useEffect(() => setPercent(health?.contingency ? String(health.contingency.percent) : ""), [health?.contingency?.percent]);

  const save = useMutation({
    mutationFn: async () => {
      const trimmed = percent.trim();
      const value = trimmed === "" ? null : Number(trimmed);
      if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100)) throw new Error("Enter a percentage from 0 to 100.");
      return apiRequest("PATCH", `/api/projects/${projectId}`, { contingencyPercent: value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "budget-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Contingency saved" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: "Couldn't save the contingency", description: error.message }),
  });

  if (!health) return null;
  const money = (value: number) => formatCurrency(value, currency);
  const { contingency, drift, biggestOverages, committed, uncommitted, toOrder } = health;

  return (
    <Card data-testid="budget-health">
      <CardHeader className="pb-3"><CardTitle className="text-lg">Budget health</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2" data-testid="health-contingency">
            <h3 className="text-sm font-medium">Contingency</h3>
            <p className="text-sm text-muted-foreground">Held apart from your lines for what nobody can see yet. Overages draw it down.</p>
            {canEdit && (
              <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
                <div className="space-y-1">
                  <Label htmlFor="contingency-percent" className="text-xs">Percent of estimate</Label>
                  <Input id="contingency-percent" inputMode="decimal" placeholder="10 to 20" value={percent} onChange={(event) => setPercent(event.target.value)} className="h-11 w-32" />
                </div>
                <Button type="submit" variant="outline" className="h-11" disabled={save.isPending}>Save</Button>
              </form>
            )}
            {contingency ? (
              <p className="text-sm" data-testid="contingency-summary">
                <strong>{money(contingency.remaining)}</strong> of {money(contingency.amount)} left
                <span className={contingency.status === "ok" ? "text-muted-foreground" : "font-medium text-destructive"}> · {STATUS_TEXT[contingency.status]}</span>
                {contingency.used > 0 && <span className="text-muted-foreground"> ({money(contingency.used)} used)</span>}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">No contingency set. Experienced renovators often hold 10 to 20 percent.</p>
            )}
          </div>

          <div className="space-y-2" data-testid="health-money">
            <h3 className="text-sm font-medium">What is still movable</h3>
            <p className="text-sm">
              <strong>{money(committed.actual)}</strong> spent across {committed.spentLines} {committed.spentLines === 1 ? "line" : "lines"}.
            </p>
            <p className="text-sm">
              <strong>{money(uncommitted.estimated)}</strong> still only estimated across {uncommitted.openLines} {uncommitted.openLines === 1 ? "line" : "lines"}. That is where to look if you need to save.
            </p>
            {toOrder.count > 0 && (
              <p className="text-sm text-muted-foreground" data-testid="health-to-order">
                {toOrder.count} chosen {toOrder.count === 1 ? "product is" : "products are"} not ordered yet
                {Object.keys(toOrder.totalsByCurrency).length > 0 && ` (${Object.entries(toOrder.totalsByCurrency).map(([code, total]) => formatCurrency(total, code)).join(", ")} listed)`}.
              </p>
            )}
          </div>
        </div>

        {drift && (
          <p className="flex items-start gap-2 rounded-md bg-muted p-3 text-sm" data-testid="health-drift">
            {drift.kind === "over" ? <TrendingUp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : drift.kind === "under" ? <TrendingDown className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : null}
            <span>
              {drift.kind === "on_track"
                ? "The lines you have bought are close to their estimates."
                : `The lines you have bought are running about ${Math.abs(Math.round(drift.percent))}% ${drift.kind === "over" ? "over" : "under"} their estimates.`}{" "}
              If the rest drifts the same way, the project lands near <strong>{money(drift.projectedTotal)}</strong>.
              {drift.kind === "over" && " Your estimates were probably optimistic, so adjust the lines you have not bought yet."}
            </span>
          </p>
        )}

        {biggestOverages.length > 0 && (
          <div data-testid="health-overages">
            <h3 className="mb-2 flex items-center gap-1 text-sm font-medium"><AlertTriangle className="h-4 w-4" aria-hidden="true" />Biggest overages</h3>
            <ol className="space-y-1 text-sm">
              {biggestOverages.map((overage) => (
                <li key={overage.id} className="flex flex-wrap justify-between gap-2">
                  <span>{overage.label} <span className="text-muted-foreground">· {overage.phase}</span></span>
                  <span className="font-medium text-destructive">+{money(overage.over)}{overage.percent != null ? ` (${Math.round(overage.percent)}%)` : ""}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
