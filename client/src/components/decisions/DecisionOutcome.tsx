import { useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { OUTCOME_LABELS, useDecisionAction } from "@/lib/decisions";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { PromoteDialog } from "./DecisionDialogs";
import type { DecisionDto, DecisionResultsDto, PromotionDto } from "@contracts/decisions";

const money = (value: unknown) => (value == null || value === "" || Number(value) === 0 ? null : `$${Number(value).toLocaleString()}`);

function UnlinkButton({ decision, promotion }: { decision: DecisionDto; promotion: PromotionDto }) {
  const unlink = useDecisionAction(decision.id, decision.projectId, () => ({ method: "DELETE", url: `/api/decisions/${decision.id}/promotions/${promotion.id}/task` }));
  return (
    <Button variant="ghost" size="sm" className="h-11" disabled={unlink.isPending} onClick={() => unlink.mutate(undefined as never)} aria-label={`Detach ${promotion.snapshot.ideaTitle ?? "idea"} from its task`}>
      <Link2Off className="mr-1 h-4 w-4" aria-hidden="true" />Detach
    </Button>
  );
}

/** The decision card: what was chosen, when and how, and the work it became. */
export function DecisionOutcome({ decision, results, canManage }: { decision: DecisionDto; results: DecisionResultsDto; canManage: boolean }) {
  const [promoteOpen, setPromoteOpen] = useState(false);
  const decidedAt = decision.decidedAt ? new Date(decision.decidedAt) : null;
  const unlinked = results.promotions.some((promotion) => !promotion.taskId);

  return (
    <Card data-testid="decision-outcome" className="border-primary/40">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />Decided
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {decision.outcomeMode ? OUTCOME_LABELS[decision.outcomeMode] : ""}
          {decidedAt ? ` · ${decidedAt.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}` : ""}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="grid gap-3 sm:grid-cols-2">
          {results.promotions.map((promotion) => (
            <li key={promotion.id} className="flex gap-3 rounded-lg border p-3" data-testid={`promotion-${promotion.id}`}>
              {promotion.snapshot.imageUrl ? (
                <img src={resolveAssetUrl(promotion.snapshot.imageUrl)} alt="" className="h-16 w-16 shrink-0 rounded object-cover" />
              ) : null}
              <div className="min-w-0 flex-1">
                {decision.slots.length > 1 && <p className="text-xs text-muted-foreground">{promotion.snapshot.slotName}</p>}
                <p className="font-medium">{promotion.snapshot.ideaTitle ?? "Chosen idea"}</p>
                {money(promotion.snapshot.estimatedCost) && <p className="text-sm text-muted-foreground">{money(promotion.snapshot.estimatedCost)}</p>}
                {promotion.sourceRemoved.idea && <p className="text-xs text-muted-foreground">The original idea was deleted. This record is kept.</p>}
                <p className="mt-1 text-sm" data-testid={`promotion-task-${promotion.id}`}>
                  {promotion.taskId ? (
                    <>Work: <Link href="/tasks" className="underline">attached to a task</Link></>
                  ) : (
                    <span className="text-muted-foreground">Not attached to a task</span>
                  )}
                </p>
              </div>
              {canManage && promotion.taskId && <UnlinkButton decision={decision} promotion={promotion} />}
            </li>
          ))}
        </ul>
        {canManage && unlinked && (
          <Button className="h-11" onClick={() => setPromoteOpen(true)} data-testid="button-promote">Turn into a task</Button>
        )}
        {promoteOpen && <PromoteDialog decision={decision} open={promoteOpen} onOpenChange={setPromoteOpen} />}
      </CardContent>
    </Card>
  );
}
