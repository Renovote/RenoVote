import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { RATING_MAX, RATING_MIN } from "@contracts/decisions";

interface ScoreControlProps {
  ideaId: string;
  /** Average of everyone's scores, or null when nobody has scored yet. */
  average: number | null;
  count: number;
  /** The signed-in person's own score. Comes from the server, so it survives a reload. */
  myScore: number | null;
  /** Read-only display, for example while previewing the public showcase. */
  readOnly?: boolean;
}

const SCORES = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, index) => RATING_MIN + index);

export function formatAverage(average: number | null): string {
  return average == null ? "–" : average.toFixed(1);
}

/** A 1-10 score for an idea: the group average on the left, your own score to change on the right. */
export function ScoreControl({ ideaId, average, count, myScore, readOnly = false }: ScoreControlProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const canScore = Boolean(user) && !readOnly;

  const mutation = useMutation({
    mutationFn: async (score: number | null) =>
      score === null
        ? apiRequest("DELETE", `/api/ideas/${ideaId}/score`)
        : apiRequest("PUT", `/api/ideas/${ideaId}/score`, { score }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      setOpen(false);
    },
    onError: () => {
      toast({ variant: "destructive", title: "Couldn't save your score", description: "Please try again." });
    },
  });

  const summary = (
    <span className="flex items-center gap-1.5 px-2 text-sm" data-testid="score-summary">
      <Star className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="font-mono font-semibold" data-testid="text-score-average">{formatAverage(average)}</span>
      <span className="text-xs text-muted-foreground" data-testid="text-score-count">
        {count === 0 ? "No scores yet" : `${count} ${count === 1 ? "score" : "scores"}`}
      </span>
    </span>
  );

  if (!canScore) {
    return <div className="flex items-center rounded-lg bg-muted p-1">{summary}</div>;
  }

  return (
    <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
      {summary}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2"
            data-testid="button-score"
            aria-label={myScore ? `Your score is ${myScore} out of ${RATING_MAX}. Change it` : "Score this idea"}
            disabled={mutation.isPending}
          >
            {myScore ? `You: ${myScore}` : "Rate"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3" align="end">
          <p className="mb-2 text-sm font-medium">How much do you like this? ({RATING_MIN} to {RATING_MAX})</p>
          <div className="grid grid-cols-5 gap-2" role="group" aria-label="Score from 1 to 10">
            {SCORES.map((score) => (
              <Button
                key={score}
                type="button"
                variant={myScore === score ? "default" : "outline"}
                className="h-11 px-0"
                aria-pressed={myScore === score}
                aria-label={`Score ${score} out of ${RATING_MAX}`}
                data-testid={`button-score-${score}`}
                disabled={mutation.isPending}
                onClick={() => mutation.mutate(score)}
              >
                {score}
              </Button>
            ))}
          </div>
          {myScore != null && (
            <Button
              type="button"
              variant="ghost"
              className="mt-2 h-11 w-full"
              data-testid="button-score-clear"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(null)}
            >
              Clear my score
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
