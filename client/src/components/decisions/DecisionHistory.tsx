import { useQuery } from "@tanstack/react-query";
import type { DecisionEvent } from "@database/schema";

const LABELS: Record<string, (payload: Record<string, unknown>) => string> = {
  created: () => "Decision created",
  updated: () => "Details changed",
  opened: (p) => `Voting opened for ${p.voters ?? "the"} ${Number(p.voters) === 1 ? "person" : "people"}`,
  round_closed: (p) =>
    `Round ${p.round} closed (${p.reason === "all_voted" ? "everyone voted" : p.reason === "deadline" ? "deadline reached" : "closed by a collaborator"})` +
    (p.classification ? `: ${String(p.classification).replace("tie", "too close to call")}` : p.outcome === "auto_decided" ? ": one option left, decided automatically" : p.outcome === "advance" ? ": moving to the shortlist" : ""),
  ready: (p) => `Round ${p.round} started after discussion`,
  revote: () => "Copied scores cleared so everyone starts fresh",
  restored: () => "A set-aside idea was restored",
  winner_set: (p) => `Winner chosen by hand${p.reason ? `: ${p.reason}` : ""}`,
  reopened: (p) => `Reopened${p.reason ? `: ${p.reason}` : ""}`,
  drawing_board: () => "Back to the drawing board",
  promoted: () => "Turned into work",
  unlinked: () => "Detached from a task",
};

/** The audit trail: every step and every override, in order. */
export function DecisionHistory({ decisionId }: { decisionId: string }) {
  const { data: events = [] } = useQuery<Array<Pick<DecisionEvent, "id" | "type" | "payload" | "createdAt">>>({
    queryKey: ["/api/decisions", decisionId, "events"],
  });
  if (events.length === 0) return null;
  return (
    <details className="rounded-lg border p-4">
      <summary className="min-h-11 cursor-pointer text-sm font-medium">History ({events.length})</summary>
      <ol className="mt-3 space-y-2 text-sm" data-testid="decision-history">
        {events.map((event) => (
          <li key={event.id} className="flex flex-wrap justify-between gap-2">
            <span>{(LABELS[event.type] ?? (() => event.type))((event.payload ?? {}) as Record<string, unknown>)}</span>
            <time className="text-muted-foreground" dateTime={event.createdAt ? new Date(event.createdAt).toISOString() : undefined}>
              {event.createdAt ? new Date(event.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}
            </time>
          </li>
        ))}
      </ol>
    </details>
  );
}
