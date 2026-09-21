import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Phase } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhaseCard } from "./PhaseCard";
import { Plus } from "lucide-react";

const emptyPhase = { name: "", estimatedCost: "", startDate: "", endDate: "" };

/** "Add phase" plus the first phase, shown next to the photo. */
export function ProjectPhasesEditor({ projectId }: { projectId: string }) {
  const { data: phases = [] } = useQuery<Phase[]>({
    queryKey: ["/api/projects", projectId, "phases"],
  });
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(emptyPhase);
  const [error, setError] = useState("");

  const create = useMutation({
    mutationFn: (data: typeof emptyPhase) =>
      apiRequest("POST", "/api/phases", {
        projectId,
        name: data.name,
        description: "",
        estimatedCost: data.estimatedCost || "0",
        status: "pending",
        progress: 0,
        order: phases.length,
        isPublic: false,
        startDate: data.startDate ? new Date(data.startDate).toISOString() : undefined,
        endDate: data.endDate ? new Date(data.endDate).toISOString() : undefined,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      setDraft(emptyPhase);
      setAdding(false);
    },
    onError: () => setError("Could not add phase. Try again."),
  });

  const save = () => {
    if (!draft.name.trim()) return setError("Enter a phase name.");
    if (draft.estimatedCost !== "" && (!Number.isFinite(Number(draft.estimatedCost)) || Number(draft.estimatedCost) < 0)) {
      return setError("Estimated budget must be a nonnegative number.");
    }
    setError("");
    create.mutate({ ...draft, name: draft.name.trim() });
  };

  return (
    <section aria-label="Project phases" className="flex flex-col gap-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Phases</p>
      {adding ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-2.5" onKeyDown={event => {
          if (event.key === "Escape") { setAdding(false); setError(""); }
        }}>
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2 flex flex-col gap-1">
              <Label htmlFor={`${projectId}-phase-name`} className="text-xs">Phase name</Label>
              <Input id={`${projectId}-phase-name`} autoFocus className="h-8 px-2 py-1 text-sm" placeholder="e.g., Electrical & Plumbing" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${projectId}-phase-cost`} className="text-xs">Estimated budget</Label>
              <Input id={`${projectId}-phase-cost`} type="number" min="0" step="0.01" className="h-8 px-2 py-1 text-sm" placeholder="0" value={draft.estimatedCost} onChange={event => setDraft({ ...draft, estimatedCost: event.target.value })} />
            </div>
            <div />
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${projectId}-phase-start`} className="text-xs">Start date</Label>
              <Input id={`${projectId}-phase-start`} type="date" className="h-8 px-2 py-1 text-sm" value={draft.startDate} onChange={event => setDraft({ ...draft, startDate: event.target.value })} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${projectId}-phase-end`} className="text-xs">End date</Label>
              <Input id={`${projectId}-phase-end`} type="date" className="h-8 px-2 py-1 text-sm" value={draft.endDate} onChange={event => setDraft({ ...draft, endDate: event.target.value })} />
            </div>
          </div>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" className="h-7 px-2.5 text-xs" disabled={create.isPending} onClick={save}>Save phase</Button>
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2.5 text-xs" disabled={create.isPending} onClick={() => { setAdding(false); setError(""); setDraft(emptyPhase); }}>Cancel</Button>
          </div>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <p className="text-xs text-muted-foreground">You can set sharing and more details after adding the phase.</p>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setAdding(true)} data-testid={`button-add-phase-${projectId}`}>
          <Plus className="h-3.5 w-3.5 mr-1" />
          Add phase
        </Button>
      )}
      {phases.length > 0 && <div className="project-card-phase-bleed"><PhaseCard phase={phases[0]} /></div>}
    </section>
  );
}

/** The rest of a project's phases, flexed under the photo. */
export function ProjectPhasesOverflow({ projectId }: { projectId: string }) {
  const { data: phases = [] } = useQuery<Phase[]>({
    queryKey: ["/api/projects", projectId, "phases"],
  });
  if (phases.length <= 1) return null;
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {phases.slice(1).map(phase => <PhaseCard key={phase.id} phase={phase} />)}
    </div>
  );
}
