import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { STANCES, useDecisionAction } from "@/lib/decisions";
import { RATING_MAX, RATING_MIN, type BallotFormCandidate, type BallotFormDto } from "@contracts/decisions";
import { CandidateThumb } from "./CandidateThumb";

interface BallotFormProps {
  decisionId: string;
  projectId: string;
  /** Poll while a round is open so the form notices when it closes. */
  live?: boolean;
  /** Render nothing, instead of an explanation, when there is no ballot for this person. */
  quiet?: boolean;
}

const RATINGS = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, index) => RATING_MIN + index);

function RatingChoice({ candidate, disabled, onPick }: { candidate: BallotFormCandidate; disabled: boolean; onPick: (value: number) => void }) {
  const title = candidate.idea?.title ?? "Removed idea";
  return (
    <fieldset className="space-y-2" data-testid={`ballot-candidate-${candidate.id}`}>
      <legend className="sr-only">{`Rate ${title} from ${RATING_MIN} to ${RATING_MAX}`}</legend>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10" role="group" aria-label={`Rating for ${title}`}>
        {RATINGS.map((rating) => (
          <Button
            key={rating}
            type="button"
            variant={candidate.myValue === rating ? "default" : "outline"}
            className="h-11 px-0"
            aria-pressed={candidate.myValue === rating}
            aria-label={`${rating} out of ${RATING_MAX} for ${title}`}
            disabled={disabled}
            onClick={() => onPick(rating)}
            data-testid={`rate-${candidate.id}-${rating}`}
          >
            {rating}
          </Button>
        ))}
      </div>
      {candidate.seeded && candidate.myValue != null && (
        <p className="text-xs text-muted-foreground">Started from the score you gave earlier. Change it if you like.</p>
      )}
    </fieldset>
  );
}

function StanceChoice({ id, title, value, disabled, onPick }: { id: string; title: string; value: number | null; disabled: boolean; onPick: (value: number) => void }) {
  return (
    <div role="radiogroup" aria-label={`Your stance on ${title}`} className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid={`ballot-candidate-${id}`}>
      {STANCES.map((stance) => (
        <Button
          key={stance.value}
          type="button"
          role="radio"
          aria-checked={value === stance.value}
          variant={value === stance.value ? "default" : "outline"}
          className={cn("h-auto min-h-11 flex-col items-start gap-0 whitespace-normal px-3 py-2 text-left")}
          disabled={disabled}
          onClick={() => onPick(stance.value)}
          data-testid={`stance-${id}-${stance.value}`}
        >
          <span className="font-medium">{stance.label}</span>
          <span className={cn("text-xs font-normal", value === stance.value ? "opacity-90" : "text-muted-foreground")}>{stance.help}</span>
        </Button>
      ))}
    </div>
  );
}

/** One person's ballot for the open round: ratings, stances on ideas, or stances on whole combinations. */
export function BallotForm({ decisionId, projectId, live = false, quiet = false }: BallotFormProps) {
  const { data: form, isLoading } = useQuery<BallotFormDto>({
    queryKey: ["/api/decisions", decisionId, "ballot"],
    refetchInterval: live ? 20_000 : false,
  });
  const save = useDecisionAction(decisionId, projectId, (values: Array<{ slotIdeaId?: string; combinationKey?: string; value: number }>) => ({
    method: "PUT",
    url: `/api/decisions/${decisionId}/ballot`,
    body: { values },
  }));
  const submit = useDecisionAction(decisionId, projectId, () => ({ method: "POST", url: `/api/decisions/${decisionId}/ballot/submit` }));

  if (isLoading || !form) return <p className="text-sm text-muted-foreground">Loading your ballot...</p>;
  if (!form.canVote || !form.round) {
    if (quiet) return null;
    return (
      <Alert>
        <Clock className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>No ballot for you right now</AlertTitle>
        <AlertDescription>{form.reason ?? "There is nothing open to vote on."}</AlertDescription>
      </Alert>
    );
  }

  const stance = form.round.method === "stance";
  const byCombination = stance && form.round.target === "combinations";
  const busy = save.isPending || submit.isPending;
  const closes = form.round.closesAt ? new Date(form.round.closesAt) : null;

  return (
    <div className="space-y-5" data-testid="ballot-form">
      {form.late && (
        <Alert>
          <AlertTitle>This round has closed</AlertTitle>
          <AlertDescription>You can still add your ballot. It is recorded as late and does not change the official result.</AlertDescription>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        {byCombination
          ? "Take a stance on each combination."
          : stance
            ? "Take a stance on each option. Slots with only one option left need nothing from you."
            : `Rate each option from ${RATING_MIN} (not for me) to ${RATING_MAX} (love it). You can skip any you have no view on.`}
        {closes && !form.late ? ` Voting closes ${closes.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : ""}
      </p>

      {form.caps && (form.caps.love.limit !== null || form.caps.cantLiveWith.limit !== null) && (
        <p className="text-sm" role="status" data-testid="ballot-caps">
          {form.caps.love.limit !== null && <span>Love it: {form.caps.love.used} of {form.caps.love.limit} used. </span>}
          {form.caps.cantLiveWith.limit !== null && <span>Can't live with it: {form.caps.cantLiveWith.used} of {form.caps.cantLiveWith.limit} used.</span>}
        </p>
      )}

      {byCombination ? (
        <ul className="space-y-4">
          {(form.combinations ?? []).map((combination, index) => (
            <li key={combination.key} className="space-y-3 rounded-lg border p-4" data-testid={`combination-${index}`}>
              <div className="flex flex-wrap gap-3">
                {combination.parts.map((part) => (
                  <div key={part.slotIdeaId} className="flex items-center gap-2">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded"><CandidateThumb imageUrls={part.imageUrls} title={part.title} /></div>
                    <div className="text-sm"><span className="text-muted-foreground">{part.slotName}</span><br /><span className="font-medium">{part.title}</span></div>
                  </div>
                ))}
              </div>
              <StanceChoice id={`combo-${index}`} title={combination.parts.map((part) => part.title).join(" with ")} value={combination.myValue} disabled={busy} onPick={(value) => save.mutate([{ combinationKey: combination.key, value }])} />
            </li>
          ))}
        </ul>
      ) : (
        form.slots.map((slot) => (
          <section key={slot.id} className="space-y-3" aria-label={slot.name}>
            {form.slots.length > 1 && <h3 className="font-medium">{slot.name}</h3>}
            {slot.fixed ? (
              <p className="rounded-md bg-muted p-3 text-sm">
                Already settled: <strong>{slot.candidates[0]?.idea?.title ?? "one option"}</strong> is the only option left here.
              </p>
            ) : (
              <ul className="space-y-4">
                {slot.candidates.map((candidate) => (
                  <li key={candidate.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start">
                    <div className="flex items-center gap-3 sm:w-56 sm:shrink-0">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded"><CandidateThumb imageUrls={candidate.idea?.imageUrls} title={candidate.idea?.title ?? "Removed idea"} /></div>
                      <div className="min-w-0">
                        <p className="font-medium">{candidate.idea?.title ?? "Removed idea"}</p>
                        {candidate.idea?.estimatedCost && Number(candidate.idea.estimatedCost) > 0 && <p className="text-sm text-muted-foreground">${Number(candidate.idea.estimatedCost).toLocaleString()}</p>}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      {stance ? (
                        <StanceChoice id={candidate.id} title={candidate.idea?.title ?? "this idea"} value={candidate.myValue} disabled={busy} onPick={(value) => save.mutate([{ slotIdeaId: candidate.id, value }])} />
                      ) : (
                        <RatingChoice candidate={candidate} disabled={busy} onPick={(value) => save.mutate([{ slotIdeaId: candidate.id, value }])} />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" className="h-11" disabled={busy || form.submitted} onClick={() => submit.mutate(undefined as never)} data-testid="button-submit-ballot">
          {form.submitted ? "Vote submitted" : form.late ? "Submit late vote" : "Submit my vote"}
        </Button>
        {form.submitted && (
          <span className="flex items-center gap-1 text-sm text-muted-foreground" role="status">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />Thanks. Results appear when the round closes.
          </span>
        )}
      </div>
    </div>
  );
}
