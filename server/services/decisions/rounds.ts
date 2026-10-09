import { MAX_ROUNDS, type DecisionStatus, type OutcomeMode, type RoundMethod } from "../../../contracts/decisions";
import type { RoundOutcome } from "./types";

export interface DecisionState {
  status: DecisionStatus;
  /** 0 while collecting, then 1-3. */
  currentRound: number;
  /** Increments each time a decision goes back to collecting (drawing board or reopen). */
  cycle: number;
}

export type DecisionEvent =
  | { type: "open" }
  // `solo` is true when only one person is voting: a tie then needs no discussion round, it is simply that person's call.
  | { type: "round_closed"; outcome: RoundOutcome; solo?: boolean }
  | { type: "ready" }
  | { type: "drawing_board" }
  | { type: "set_winner" }
  | { type: "reopen" };

export interface Transition {
  state: DecisionState;
  /** Set when the transition starts a new round. */
  openRound: { number: number; method: RoundMethod } | null;
  /** Set when the transition ends the decision. */
  outcomeMode: OutcomeMode | null;
}

export class IllegalTransitionError extends Error {
  constructor(state: DecisionState, event: DecisionEvent) {
    super(`Cannot apply "${event.type}" to a decision that is ${state.status} (round ${state.currentRound}).`);
    this.name = "IllegalTransitionError";
  }
}

const roundMethod = (number: number): RoundMethod => (number === 1 ? "rating" : "stance");

/**
 * The decision lifecycle as a pure function. Authorization (only collaborators
 * trigger manual events) and optimistic locking live in the service; this only
 * says which moves are legal and where they lead.
 *
 *   collecting --open--> voting(1, rating)
 *   voting(1) closed: every slot single -> decided(automatic) | otherwise voting(2, stance)
 *   voting(2) closed: clear -> decided(vote) | no_clear -> discussing (needs_call if one voter)
 *   discussing --ready--> voting(3, stance)
 *   voting(3) closed: clear -> decided(vote) | no_clear -> needs_call
 *   needs_call --drawing_board--> collecting (new cycle)
 *   any state --set_winner--> decided(manual)
 *   decided --reopen--> collecting (new cycle)
 */
export function transition(state: DecisionState, event: DecisionEvent): Transition {
  const illegal = () => new IllegalTransitionError(state, event);
  const start = (number: number): Transition => ({
    state: { ...state, status: "voting", currentRound: number },
    openRound: { number, method: roundMethod(number) },
    outcomeMode: null,
  });
  const decided = (mode: OutcomeMode): Transition => ({
    state: { ...state, status: "decided" },
    openRound: null,
    outcomeMode: mode,
  });
  const backToCollecting = (): Transition => ({
    state: { status: "collecting", currentRound: 0, cycle: state.cycle + 1 },
    openRound: null,
    outcomeMode: null,
  });

  switch (event.type) {
    case "open":
      if (state.status !== "collecting") throw illegal();
      return start(1);

    case "round_closed": {
      if (state.status !== "voting") throw illegal();
      const round = state.currentRound;
      switch (event.outcome) {
        case "auto_decided":
          return decided("automatic");
        case "clear":
          if (round < 2) throw illegal();
          return decided("vote");
        case "advance":
          if (round !== 1) throw illegal();
          return start(2);
        case "no_clear":
          if (round === 2 && !event.solo) {
            return { state: { ...state, status: "discussing" }, openRound: null, outcomeMode: null };
          }
          // Alone, there is nobody to talk it over with, and a third round would repeat the same answer.
          if (round === MAX_ROUNDS || (round === 2 && event.solo)) {
            return { state: { ...state, status: "needs_call" }, openRound: null, outcomeMode: null };
          }
          throw illegal();
      }
      throw illegal();
    }

    case "ready":
      if (state.status !== "discussing") throw illegal();
      return start(3);

    case "drawing_board":
      if (state.status !== "needs_call" && state.status !== "discussing") throw illegal();
      return backToCollecting();

    case "set_winner":
      // A collaborator can always make the call by hand, even before any vote
      // (a quick decision) or right after a reopen.
      return decided("manual");

    case "reopen":
      if (state.status !== "decided") throw illegal();
      return backToCollecting();
  }
}
