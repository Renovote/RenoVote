import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  STANCE_CANT_LIVE_WITH,
  STANCE_FINE,
  STANCE_LOVE,
  STANCE_RATHER_NOT,
  type DecisionStatus,
} from "@contracts/decisions";

export const STATUS_LABELS: Record<DecisionStatus, string> = {
  collecting: "Collecting ideas",
  voting: "Voting",
  discussing: "Time to talk",
  needs_call: "Needs a final call",
  decided: "Decided",
};

export const STATUS_HELP: Record<DecisionStatus, string> = {
  collecting: "Add the ideas people are choosing between, then open the vote.",
  voting: "Everyone on the voter list rates the options. Results stay private until the round closes.",
  discussing: "There is no clear winner yet. Sit down and go over it, then start the next round.",
  needs_call: "The votes did not settle it. Pick a winner together, or go back to the drawing board.",
  decided: "This decision is made and recorded.",
};

export const STANCES = [
  { value: STANCE_LOVE, label: "Love it", help: "My pick here" },
  { value: STANCE_FINE, label: "Fine", help: "I can live with it" },
  { value: STANCE_RATHER_NOT, label: "Rather not", help: "I would prefer another" },
  { value: STANCE_CANT_LIVE_WITH, label: "Can't live with it", help: "A real objection" },
] as const;

export const stanceLabel = (value: number | null | undefined) =>
  STANCES.find((stance) => stance.value === value)?.label ?? "No stance yet";

export const OUTCOME_LABELS: Record<string, string> = {
  automatic: "Decided automatically",
  vote: "Decided by vote",
  manual: "Chosen by a collaborator",
  migrated: "Carried over from an earlier version",
};

export const CULL_RULE_TEXT: Record<string, string> = {
  below_curve: "scored clearly below the other options",
  low_majority: "most people rated it low",
  not_selected: "another option was chosen",
};

export const CLASSIFICATION_TEXT: Record<string, { title: string; body: string }> = {
  clear: { title: "Clear winner", body: "One option leads for everyone." },
  tie: { title: "Too close to call", body: "Two options are level. Talk about what matters most to each person." },
  split: { title: "A real split", body: "People feel strongly in different directions. This deserves a conversation, not a count." },
};

/** The query keys a decision's screens read, so one mutation can refresh them all. */
export const decisionKeys = (decisionId: string, projectId?: string) => ({
  detail: ["/api/decisions", decisionId],
  results: ["/api/decisions", decisionId, "results"],
  ballot: ["/api/decisions", decisionId, "ballot"],
  events: ["/api/decisions", decisionId, "events"],
  list: projectId ? ["/api/projects", projectId, "decisions"] : undefined,
});

/**
 * Runs a decision API call and then refreshes everything on screen for it. Errors
 * are surfaced by the app's shared mutation error toast, so callers only handle success.
 */
export function useDecisionAction<TBody = unknown>(
  decisionId: string,
  projectId: string | undefined,
  request: (body: TBody) => { method: string; url: string; body?: unknown },
  onDone?: (response: Response) => void,
) {
  const client = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: async (body: TBody) => {
      const { method, url, body: payload } = request(body);
      return apiRequest(method, url, payload);
    },
    onSuccess: (response) => {
      const keys = decisionKeys(decisionId, projectId);
      for (const key of [keys.detail, keys.results, keys.ballot, keys.events, keys.list]) {
        if (key) client.invalidateQueries({ queryKey: key });
      }
      client.invalidateQueries({ queryKey: ["/api/projects"] });
      onDone?.(response);
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: "That didn't work", description: error.message });
    },
  });
}
