import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { decisionKeys, useDecisionAction } from "@/lib/decisions";
import { CandidateThumb } from "./CandidateThumb";
import type { Idea } from "@contracts/models";
import { COMBINATION_WARN, type AlsoInNotice, type DecisionDto, type DecisionSlotDto } from "@contracts/decisions";

interface DecisionSetupProps {
  decision: DecisionDto;
  canEdit: boolean;
}

function IdeaPicker({ decision, slot, ideas }: { decision: DecisionDto; slot: DecisionSlotDto; ideas: Idea[] }) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const savedIds = slot.candidates.map((candidate) => candidate.ideaId);
  // The selection lives here, not in props: several quick clicks must build on each other
  // instead of each one starting again from the last saved list.
  const [selected, setSelected] = useState<string[]>(savedIds);
  const pending = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => setSelected(savedIds), [savedIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(pending.current), []);
  const chosen = new Set(selected);
  // An idea already in another slot of this decision cannot be picked here.
  const elsewhere = new Set(decision.slots.filter((other) => other.id !== slot.id).flatMap((other) => other.candidates.map((candidate) => candidate.ideaId)));
  const visible = ideas.filter((idea) => !idea.isArchived && idea.title.toLowerCase().includes(search.trim().toLowerCase()));

  const save = async (ideaIds: string[]) => {
    try {
      const response = await apiRequest("PUT", `/api/decisions/${decision.id}/slots/${slot.id}/ideas`, { ideaIds });
      const body = (await response.json()) as { alsoIn: AlsoInNotice[] };
      const keys = decisionKeys(decision.id, decision.projectId);
      queryClient.invalidateQueries({ queryKey: keys.detail });
      if (keys.list) queryClient.invalidateQueries({ queryKey: keys.list });
      if (body.alsoIn?.length) {
        const names = [...new Set(body.alsoIn.map((notice) => notice.decisionTitle))].join(", ");
        toast({ title: "Heads up", description: `Some of these ideas are also in another open decision: ${names}. That is fine; each decision keeps its own votes.` });
      }
    } catch (error) {
      toast({ variant: "destructive", title: "Couldn't update the options", description: (error as Error).message });
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-11" data-testid={`button-add-ideas-${slot.id}`}>
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />Add or remove ideas
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3" align="start">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ideas" aria-label="Search ideas" className="mb-2 h-11" />
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">No matching ideas. Add ideas on the Ideas page.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label="Ideas">
            {visible.map((idea) => (
              <li key={idea.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={chosen.has(idea.id)}
                    disabled={elsewhere.has(idea.id)}
                    onCheckedChange={(checked) => {
                      const next = checked === true ? [...new Set([...selected, idea.id])] : selected.filter((id) => id !== idea.id);
                      setSelected(next);
                      // Wait a beat so a run of clicks becomes one save of the final list.
                      clearTimeout(pending.current);
                      pending.current = setTimeout(() => void save(next), 300);
                    }}
                  />
                  <span className="truncate">{idea.title}</span>
                  {elsewhere.has(idea.id) && <span className="text-xs text-muted-foreground">in another slot</span>}
                </label>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function SlotCard({ decision, slot, ideas, canEdit, onlySlot }: { decision: DecisionDto; slot: DecisionSlotDto; ideas: Idea[]; canEdit: boolean; onlySlot: boolean }) {
  const [name, setName] = useState(slot.name);
  const rename = useDecisionAction(decision.id, decision.projectId, (next: string) => ({ method: "PATCH", url: `/api/decisions/${decision.id}/slots/${slot.id}`, body: { name: next } }));
  const remove = useDecisionAction(decision.id, decision.projectId, () => ({ method: "DELETE", url: `/api/decisions/${decision.id}/slots/${slot.id}` }));
  const drop = async (ideaId: string) => {
    const ideaIds = slot.candidates.map((candidate) => candidate.ideaId).filter((id) => id !== ideaId);
    await apiRequest("PUT", `/api/decisions/${decision.id}/slots/${slot.id}/ideas`, { ideaIds });
    queryClient.invalidateQueries({ queryKey: decisionKeys(decision.id).detail });
    const list = decisionKeys(decision.id, decision.projectId).list;
    if (list) queryClient.invalidateQueries({ queryKey: list });
  };

  return (
    <section className="space-y-3 rounded-lg border p-4" aria-label={`Slot ${slot.name}`} data-testid={`slot-${slot.id}`}>
      <div className="flex items-center gap-2">
        {canEdit ? (
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => name.trim() && name.trim() !== slot.name && rename.mutate(name.trim())}
            aria-label="Slot name"
            className="h-11 font-medium"
            maxLength={100}
          />
        ) : (
          <h3 className="font-medium">{slot.name}</h3>
        )}
        {canEdit && !onlySlot && (
          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Remove slot ${slot.name}`} onClick={() => remove.mutate(undefined as never)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      {slot.candidates.length === 0 ? (
        <p className="text-sm text-muted-foreground">No ideas yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label={`Ideas in ${slot.name}`}>
          {slot.candidates.map((candidate) => (
            <li key={candidate.id} className="flex items-center gap-3 rounded-md border p-2" data-testid={`candidate-${candidate.id}`}>
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded">
                <CandidateThumb imageUrls={candidate.idea?.imageUrls} title={candidate.idea?.title ?? "Removed idea"} />
              </div>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{candidate.idea?.title ?? "Removed idea"}</span>
              {canEdit && (
                <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Remove ${candidate.idea?.title ?? "idea"} from ${slot.name}`} onClick={() => void drop(candidate.ideaId)}>
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && <IdeaPicker decision={decision} slot={slot} ideas={ideas} />}
    </section>
  );
}

/** The collecting stage: name the slots and put ideas in them. */
export function DecisionSetup({ decision, canEdit }: DecisionSetupProps) {
  const editable = canEdit && decision.status === "collecting";
  const [newSlot, setNewSlot] = useState("");
  const { data: ideas = [] } = useQuery<Idea[]>({
    queryKey: ["/api/projects", decision.projectId, "ideas"],
    enabled: editable,
  });
  const addSlot = useDecisionAction(decision.id, decision.projectId, (name: string) => ({ method: "POST", url: `/api/decisions/${decision.id}/slots`, body: { name } }), () => setNewSlot(""));

  return (
    <div className="space-y-4">
      {decision.slots.length > 1 && (
        <p className="text-sm text-muted-foreground">
          This decision picks one idea from each slot, and the winner is the best combination. Everyone rates the individual ideas.
        </p>
      )}
      {decision.slots.map((slot) => (
        <SlotCard key={slot.id} decision={decision} slot={slot} ideas={ideas} canEdit={editable} onlySlot={decision.slots.length === 1} />
      ))}
      {decision.combinationCount > COMBINATION_WARN && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          That is {decision.combinationCount} combinations. Voting works, but fewer options make it easier to compare.
        </p>
      )}
      {editable && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (newSlot.trim()) addSlot.mutate(newSlot.trim());
          }}
        >
          <Input value={newSlot} onChange={(event) => setNewSlot(event.target.value)} placeholder="Add another slot, such as Cabinet colour" aria-label="New slot name" className="h-11" maxLength={100} />
          <Button type="submit" variant="outline" className="h-11" disabled={!newSlot.trim() || addSlot.isPending}>Add slot</Button>
        </form>
      )}
    </div>
  );
}
