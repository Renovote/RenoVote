import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useDecisionAction } from "@/lib/decisions";
import { ConfirmAction, PickWinnerDialog, ReopenDialog } from "./DecisionDialogs";
import type { DecisionDto } from "@contracts/decisions";

/**
 * The buttons that move a decision along. Only collaborators see them, and the
 * server checks again. Each one carries the version the page was showing, so a
 * stale page is told to reload instead of acting on old information.
 */
/** A lifecycle POST that carries the version the page was showing. */
function usePost(decision: DecisionDto, path: string) {
  return useDecisionAction(decision.id, decision.projectId, () => ({ method: "POST", url: `/api/decisions/${decision.id}/${path}`, body: { version: decision.version } }));
}

export function DecisionControls({ decision, hasEmptySlot, hasSeededBallots }: { decision: DecisionDto; hasEmptySlot: boolean; hasSeededBallots: boolean }) {
  const [confirm, setConfirm] = useState<null | "close" | "board">(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const open = usePost(decision, "open");
  const close = usePost(decision, "rounds/current/close");
  const ready = usePost(decision, "ready");
  const revote = usePost(decision, "revote");
  const board = usePost(decision, "drawing-board");
  const status = decision.status;

  return (
    <div className="flex flex-wrap gap-2" data-testid="decision-controls">
      {status === "collecting" && (
        <Button className="h-11" disabled={hasEmptySlot || open.isPending} onClick={() => open.mutate(undefined as never)} data-testid="button-open-vote">
          Open for voting
        </Button>
      )}
      {status === "voting" && (
        <>
          <Button className="h-11" variant="outline" disabled={close.isPending} onClick={() => setConfirm("close")} data-testid="button-close-round">Close this round now</Button>
          {decision.currentRound === 1 && hasSeededBallots && (
            <Button className="h-11" variant="outline" disabled={revote.isPending} onClick={() => revote.mutate(undefined as never)} data-testid="button-revote">Start everyone fresh</Button>
          )}
        </>
      )}
      {status === "discussing" && (
        <Button className="h-11" disabled={ready.isPending} onClick={() => ready.mutate(undefined as never)} data-testid="button-ready">We have talked, start the next round</Button>
      )}
      {(status === "discussing" || status === "needs_call") && (
        <Button className="h-11" variant="outline" disabled={board.isPending} onClick={() => setConfirm("board")} data-testid="button-drawing-board">Back to the drawing board</Button>
      )}
      {status !== "decided" && (
        <Button className="h-11" variant={status === "needs_call" ? "default" : "outline"} onClick={() => setPickOpen(true)} data-testid="button-pick-winner">Pick the winner myself</Button>
      )}
      {status === "decided" && (
        <>
          <Button className="h-11" variant="outline" onClick={() => setPickOpen(true)} data-testid="button-edit-winner">Change the winner</Button>
          <Button className="h-11" variant="outline" onClick={() => setReopenOpen(true)} data-testid="button-reopen">Reopen</Button>
        </>
      )}
      {status === "collecting" && hasEmptySlot && <p className="basis-full text-sm text-muted-foreground">Put at least one idea in every slot to open the vote.</p>}

      <ConfirmAction
        open={confirm === "close"}
        onOpenChange={(value) => !value && setConfirm(null)}
        title="Close this round?"
        description="Voting stops now and the result is worked out from the ballots that are in. People who have not voted are left out."
        confirmLabel="Close the round"
        onConfirm={() => close.mutate(undefined as never)}
      />
      <ConfirmAction
        open={confirm === "board"}
        onOpenChange={(value) => !value && setConfirm(null)}
        title="Go back to the drawing board?"
        description="The decision returns to collecting ideas so you can add new options and vote again. The earlier rounds stay in the record."
        confirmLabel="Start again"
        onConfirm={() => board.mutate(undefined as never)}
      />
      {pickOpen && <PickWinnerDialog decision={decision} open={pickOpen} onOpenChange={setPickOpen} />}
      {reopenOpen && <ReopenDialog decision={decision} open={reopenOpen} onOpenChange={setReopenOpen} />}
    </div>
  );
}
