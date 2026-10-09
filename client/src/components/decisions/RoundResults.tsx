import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CLASSIFICATION_TEXT, CULL_RULE_TEXT, stanceLabel, useDecisionAction } from "@/lib/decisions";
import type { DecisionDto, DecisionResultsDto, RoundDto, TargetScoreView } from "@contracts/decisions";

interface RoundResultsProps {
  decision: DecisionDto;
  results: DecisionResultsDto;
  canManage: boolean;
}

interface ResultSnapshot {
  outcome?: string;
  classification?: { kind: string; reasons: string[]; margin: number } | null;
  cull?: { declined: Array<{ key: string; rule: string; mean: number }> } | null;
  scores?: Record<string, TargetScoreView>;
  ranked?: Array<{ key: string; slotIdeaIds: string[]; score: number }>;
  combinationCount?: number;
}

const format = (value: number | null | undefined, digits = 1) => (value == null ? "–" : value.toFixed(digits));
const percent = (value: number | undefined) => `${Math.round((value ?? 0) * 100)}%`;

function RestoreButton({ decision, slotIdeaId, title }: { decision: DecisionDto; slotIdeaId: string; title: string }) {
  const restore = useDecisionAction(decision.id, decision.projectId, () => ({ method: "POST", url: `/api/decisions/${decision.id}/restore`, body: { slotIdeaId } }));
  return (
    <Button variant="outline" size="sm" className="h-11" disabled={restore.isPending} onClick={() => restore.mutate(undefined as never)} aria-label={`Restore ${title}`}>
      Restore
    </Button>
  );
}

function RoundCard({ round, decision, canManage }: { round: RoundDto; decision: DecisionDto; canManage: boolean }) {
  const titles = new Map<string, { title: string; slot: string; state: string; reason: unknown }>();
  for (const slot of decision.slots) {
    for (const candidate of slot.candidates) {
      titles.set(candidate.id, { title: candidate.idea?.title ?? "Removed idea", slot: slot.name, state: candidate.state, reason: candidate.declineReason });
    }
  }
  const snapshot = (round.result ?? {}) as ResultSnapshot;
  const stance = round.method === "stance";
  const closed = round.status === "closed";
  const overdue = !closed && round.closesAt != null && new Date(round.closesAt).getTime() < Date.now();
  const solo = decision.rosterSize === 1;
  const classification = snapshot.classification
    ? solo && snapshot.classification.kind === "tie"
      ? { title: CLASSIFICATION_TEXT.tie.title, body: "Nothing separates these options, so it is your call." }
      : CLASSIFICATION_TEXT[snapshot.classification.kind]
    : null;
  const canRestore = canManage && ["voting", "discussing", "needs_call"].includes(decision.status);
  const idKeys = Object.keys(snapshot.scores ?? {}).filter((key) => titles.has(key));
  const comboKeys = Object.keys(snapshot.scores ?? {}).filter((key) => !titles.has(key));
  const nameOfCombination = (ids: string[]) => ids.map((id) => titles.get(id)?.title ?? "Removed idea").join(" + ");

  return (
    <Card data-testid={`round-${round.cycle}-${round.number}`}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
        <CardTitle className="text-base">
          Round {round.number} · {stance ? (round.target === "combinations" ? "Shortlist, whole combinations" : "Shortlist") : "Rating"}
          {decision.currentCycle > 1 && ` · attempt ${round.cycle}`}
        </CardTitle>
        <div className="flex items-center gap-2">
          {overdue && <Badge variant="destructive">Overdue</Badge>}
          <Badge variant={closed ? "secondary" : "default"}>{closed ? "Closed" : "Open"}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground" data-testid={`round-progress-${round.number}`}>
          {round.progress.finished} of {round.progress.required} {round.progress.required === 1 ? "person has" : "people have"} voted
          {round.closeReason ? ` · closed ${round.closeReason === "all_voted" ? "when everyone voted" : round.closeReason === "deadline" ? "at the deadline" : "by a collaborator"}` : ""}
          {round.lateBallotCount > 0 ? ` · ${round.lateBallotCount} late` : ""}
        </p>

        {round.hidden && (
          <p className="rounded-md bg-muted p-3 text-sm" role="status">
            Votes stay private until this round closes, so nobody is swayed by early voters.
          </p>
        )}

        {closed && snapshot.outcome === "manual_override" && <p className="text-sm">A collaborator picked the winner, so this round was closed without a count.</p>}

        {classification && (
          <div className="rounded-md border p-3" data-testid={`classification-${round.number}`}>
            <p className="font-medium">{classification.title}</p>
            <p className="text-sm text-muted-foreground">{classification.body}</p>
          </div>
        )}

        {snapshot.cull && snapshot.cull.declined.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">Set aside after this round</p>
            <ul className="space-y-2">
              {snapshot.cull.declined.map((entry) => {
                const info = titles.get(entry.key);
                return (
                  <li key={entry.key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span><strong>{info?.title ?? "Removed idea"}</strong> {CULL_RULE_TEXT[entry.rule] ?? ""} (average {format(entry.mean)})</span>
                    {canRestore && info?.state === "declined" && <RestoreButton decision={decision} slotIdeaId={entry.key} title={info.title} />}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {closed && idKeys.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Scores for round {round.number}</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Option</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Average</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Voted</th>
                  {stance && <th scope="col" className="py-2 pr-3 font-medium">Love it</th>}
                  {stance && <th scope="col" className="py-2 font-medium">Can't live with</th>}
                </tr>
              </thead>
              <tbody>
                {idKeys.map((key) => {
                  const score = snapshot.scores![key];
                  const info = titles.get(key)!;
                  return (
                    <tr key={key} className="border-b last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-normal">{info.title}{decision.slots.length > 1 && <span className="text-muted-foreground"> · {info.slot}</span>}</th>
                      <td className="py-2 pr-3 font-mono">{format(score.mean)}</td>
                      <td className="py-2 pr-3">{score.count}</td>
                      {stance && <td className="py-2 pr-3">{percent(score.loveShare)}</td>}
                      {stance && <td className="py-2">{percent(score.objectionShare)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {closed && comboKeys.length > 0 && snapshot.ranked && (
          <ol className="space-y-1 text-sm">
            {snapshot.ranked.slice(0, 5).map((entry) => (
              <li key={entry.key}><span className="font-mono">{format(entry.score, 2)}</span> · {nameOfCombination(entry.slotIdeaIds)}</li>
            ))}
          </ol>
        )}

        {closed && decision.slots.length > 1 && idKeys.length > 0 && snapshot.ranked && snapshot.ranked.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-medium">Best combinations</p>
            <ol className="space-y-1 text-sm">
              {snapshot.ranked.slice(0, 3).map((entry) => (
                <li key={entry.key}><span className="font-mono">{format(entry.score, 2)}</span> · {nameOfCombination(entry.slotIdeaIds)}</li>
              ))}
            </ol>
          </div>
        )}

        {round.withLate && round.withLate.length > 0 && (
          <div className="rounded-md border border-dashed p-3 text-sm" data-testid={`with-late-${round.number}`}>
            <p className="font-medium">With late ballots</p>
            <p className="text-muted-foreground">Late ballots do not change the official result. If they counted, the top choice would be {nameOfCombination(round.withLate[0].slotIdeaIds)}.</p>
          </div>
        )}

        {round.perPerson && round.perPerson.length > 0 && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Who said what</summary>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid={`per-person-${round.number}`}>
                <caption className="sr-only">Each person's ballot in round {round.number}</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Person</th>
                    {[...new Set(round.perPerson.flatMap((person) => Object.keys(person.values)))].map((key) => (
                      <th scope="col" key={key} className="py-2 pr-3 font-medium">{titles.get(key)?.title ?? nameOfCombination(key.split("|"))}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {round.perPerson.map((person) => {
                    const columns = [...new Set(round.perPerson!.flatMap((p) => Object.keys(p.values)))];
                    return (
                      <tr key={`${person.voterIdentityId}-${person.isLate}`} className="border-b last:border-0">
                        <th scope="row" className="py-2 pr-3 text-left font-normal">{person.displayName ?? "Someone"}{person.isLate && <Badge variant="outline" className="ml-2">late</Badge>}</th>
                        {columns.map((key) => (
                          <td key={key} className="py-2 pr-3">{person.values[key] == null ? "–" : stance ? stanceLabel(person.values[key]) : person.values[key]}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

/** Every round of the decision so far, newest first. */
export function RoundResults({ decision, results, canManage }: RoundResultsProps) {
  if (results.rounds.length === 0) return null;
  return (
    <div className="space-y-4" data-testid="round-results">
      {[...results.rounds].reverse().map((round) => (
        <RoundCard key={round.id} round={round} decision={decision} canManage={canManage} />
      ))}
    </div>
  );
}
