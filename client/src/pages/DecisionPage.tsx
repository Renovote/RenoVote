import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BallotForm } from "@/components/decisions/BallotForm";
import { DecisionControls } from "@/components/decisions/DecisionControls";
import { DecisionHistory } from "@/components/decisions/DecisionHistory";
import { DecisionOutcome } from "@/components/decisions/DecisionOutcome";
import { DecisionSettingsForm } from "@/components/decisions/DecisionSettingsForm";
import { DecisionSetup } from "@/components/decisions/DecisionSetup";
import { RoundResults } from "@/components/decisions/RoundResults";
import { RoomUseProposals } from "@/components/decisions/RoomUseProposals";
import { RoomUseSettings } from "@/components/decisions/RoomUseSettings";
import { STATUS_HELP, STATUS_LABELS } from "@/lib/decisions";
import type { DecisionDto, DecisionResultsDto } from "@contracts/decisions";

export default function DecisionPage({ id }: { id: string }) {
  const { data: decision, isLoading, error } = useQuery<DecisionDto>({
    queryKey: ["/api/decisions", id],
    // While people are voting the page quietly checks whether the round has closed.
    refetchInterval: (query) => (query.state.data?.status === "voting" ? 20_000 : false),
  });
  const started = decision != null && decision.status !== "collecting";
  const { data: results } = useQuery<DecisionResultsDto>({
    queryKey: ["/api/decisions", id, "results"],
    enabled: started || (decision?.currentCycle ?? 1) > 1,
    refetchInterval: decision?.status === "voting" ? 20_000 : false,
  });

  if (isLoading) {
    return (
      <div className="journal-page space-y-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }
  if (error || !decision) {
    return (
      <div className="journal-page">
        <Link href="/decisions" className="inline-flex min-h-11 items-center gap-1 text-sm underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All decisions</Link>
        <p className="mt-4" role="alert">We couldn't open that decision. It may have been deleted, or you may not have access.</p>
      </div>
    );
  }

  const canManage = decision.permissions?.canManage ?? false;
  const roomUse = decision.kind === "room_use";
  // For a room the uses are hidden from each person until voting opens, so the page cannot count them itself.
  const hasEmptySlot = roomUse
    ? (decision.permissions?.totalProposals ?? 0) === 0
    : decision.slots.some((slot) => !slot.candidates.some((candidate) => candidate.state === "candidate"));
  // Copied-in scores only exist in round 1, and only when the decision was set up to start from them.
  const hasSeededBallots = decision.settings.seedFromScores;
  const overdue = decision.dueAt && decision.status === "voting" && new Date(decision.dueAt).getTime() < Date.now();

  return (
    <div className="journal-page space-y-6">
      <div>
        <Link href="/decisions" className="inline-flex min-h-11 items-center gap-1 text-sm underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All decisions</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold" data-testid="decision-title">{decision.title}</h1>
          <Badge data-testid="decision-status">{STATUS_LABELS[decision.status]}</Badge>
          {decision.dueAt && decision.status !== "decided" && (
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              {overdue ? "Overdue since " : "Due "}
              {new Date(decision.dueAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </span>
          )}
        </div>
        {decision.description && <p className="mt-2 text-muted-foreground">{decision.description}</p>}
        <p className="mt-2 text-sm" data-testid="decision-help">
          {roomUse && decision.status === "collecting"
            ? "Everyone asked writes what this room must do. Nobody sees anyone else's until voting opens."
            : roomUse && decision.status === "decided"
              ? "These are what this room is for."
              : decision.rosterSize === 1 && decision.status === "needs_call"
                ? "Nothing stood out clearly. It is your call: pick the winner, or go back to the drawing board."
                : STATUS_HELP[decision.status]}
        </p>
      </div>

      {canManage && <DecisionControls decision={decision} hasEmptySlot={hasEmptySlot} hasSeededBallots={hasSeededBallots} />}

      {decision.status === "decided" && roomUse && (
        <Card data-testid="room-use-outcome" className="border-primary/40">
          <CardHeader className="pb-3"><CardTitle className="text-lg">This room is for</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {decision.slots.flatMap((slot) => slot.candidates).filter((candidate) => candidate.state === "won").map((candidate) => (
                <li key={candidate.id} className="rounded-md border p-3 font-medium">{candidate.idea?.title}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {decision.status === "decided" && !roomUse && results && <DecisionOutcome decision={decision} results={results} canManage={canManage} />}

      {decision.status === "voting" && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">Your vote</CardTitle></CardHeader>
          <CardContent><BallotForm decisionId={decision.id} projectId={decision.projectId} live /></CardContent>
        </Card>
      )}

      {decision.status === "decided" && <BallotForm decisionId={decision.id} projectId={decision.projectId} quiet />}

      {decision.status === "collecting" && roomUse && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">What is this room for?</CardTitle></CardHeader>
          <CardContent><RoomUseProposals decision={decision} /></CardContent>
        </Card>
      )}

      {decision.status === "collecting" && roomUse && canManage && (
        <details className="rounded-lg border p-4">
          <summary className="min-h-11 cursor-pointer text-sm font-medium">Who takes part and how many uses</summary>
          <div className="mt-4"><RoomUseSettings decision={decision} /></div>
        </details>
      )}

      {decision.status === "collecting" && !roomUse && (
        <>
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-lg">Options</CardTitle></CardHeader>
            <CardContent><DecisionSetup decision={decision} canEdit={canManage} /></CardContent>
          </Card>
          <details className="rounded-lg border p-4" open={canManage}>
            <summary className="min-h-11 cursor-pointer text-sm font-medium">How this vote works</summary>
            <div className="mt-4"><DecisionSettingsForm decision={decision} canEdit={canManage} /></div>
          </details>
        </>
      )}

      {started && results && <RoundResults decision={decision} results={results} canManage={canManage} />}

      {decision.status !== "collecting" && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">{roomUse ? "The uses put forward" : "The options"}</CardTitle></CardHeader>
          <CardContent><DecisionSetup decision={decision} canEdit={false} /></CardContent>
        </Card>
      )}

      <DecisionHistory decisionId={decision.id} />
    </div>
  );
}
