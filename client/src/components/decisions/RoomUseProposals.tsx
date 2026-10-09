import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useDecisionAction } from "@/lib/decisions";
import type { DecisionDto } from "@contracts/decisions";

/**
 * Writing what a room must do. Each person sees only their own uses until voting opens, so the first
 * to speak does not set the answer. Collaborators see how many have been put forward, not what they say.
 */
export function RoomUseProposals({ decision }: { decision: DecisionDto }) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const permissions = decision.permissions;
  const mine = decision.slots.flatMap((slot) => slot.candidates).filter((candidate) => candidate.addedById === user?.id);
  const limit = permissions?.proposalsLimit ?? 5;
  const used = permissions?.proposalsUsed ?? mine.length;
  const total = permissions?.totalProposals ?? mine.length;

  const add = useDecisionAction(decision.id, decision.projectId, (text: string) => ({ method: "POST", url: `/api/decisions/${decision.id}/proposals`, body: { title: text } }), () => setTitle(""));
  const withdraw = useDecisionAction(decision.id, decision.projectId, (linkId: string) => ({ method: "DELETE", url: `/api/decisions/${decision.id}/proposals/${linkId}` }));

  return (
    <div className="space-y-4" data-testid="room-use-proposals">
      <p className="text-sm text-muted-foreground">
        Write what this room must <strong>do</strong>, not what it should look like. For a kitchen: "seat four without bumping elbows" or "somewhere the kids can do homework while I cook".
        Nobody sees anyone else's until voting opens.
      </p>

      {permissions?.canPropose ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) add.mutate(title.trim());
          }}
        >
          <div className="flex-1 space-y-1">
            <Label htmlFor="room-use-title">A use for this room</Label>
            <Input id="room-use-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={255} className="h-11" placeholder="Seat four people" />
          </div>
          <Button type="submit" className="h-11 self-end" disabled={!title.trim() || add.isPending} data-testid="button-add-use">Add</Button>
        </form>
      ) : (
        <p className="rounded-md bg-muted p-3 text-sm" role="status">
          {used >= limit ? `You have put forward all ${limit} of your uses.` : "You are not one of the people asked about this room, or voting has opened."}
        </p>
      )}

      <p className="text-sm" data-testid="room-use-count">
        You have put forward {used} of {limit}.
        {permissions?.canManage && total > 0 && <span className="text-muted-foreground"> {total} {total === 1 ? "use has" : "uses have"} been put forward in all. They stay hidden until you open voting.</span>}
      </p>

      {mine.length > 0 && (
        <ul className="space-y-2" aria-label="Your uses">
          {mine.map((candidate) => (
            <li key={candidate.id} className="flex items-center justify-between gap-2 rounded-md border p-2" data-testid={`my-use-${candidate.id}`}>
              <span className="text-sm">{candidate.idea?.title}</span>
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Withdraw ${candidate.idea?.title}`} disabled={withdraw.isPending} onClick={() => withdraw.mutate(candidate.id)}>
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
