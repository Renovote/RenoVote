import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useDecisionAction } from "@/lib/decisions";
import { MAX_ROOM_USES } from "@contracts/decisions";
import type { Phase, Task } from "@contracts/models";
import type { DecisionDto } from "@contracts/decisions";

/** A yes/no confirmation for actions that cannot be quietly undone. */
export function ConfirmAction({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Not now</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Picks the winner by hand: one idea per slot, from any state. */
export function PickWinnerDialog({ decision, open, onOpenChange }: { decision: DecisionDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  if (decision.kind === "room_use") return <PickUsesDialog decision={decision} open={open} onOpenChange={onOpenChange} />;
  return <PickOneEachDialog decision={decision} open={open} onOpenChange={onOpenChange} />;
}

/** A room is for a handful of uses: tick between one and the limit. */
function PickUsesDialog({ decision, open, onOpenChange }: { decision: DecisionDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  const limit = decision.settings.pickCount ?? MAX_ROOM_USES;
  const all = decision.slots.flatMap((slot) => slot.candidates);
  const [picked, setPicked] = useState<string[]>(() => all.filter((candidate) => candidate.state === "won").map((candidate) => candidate.id));
  const [reason, setReason] = useState("");
  const pick = useDecisionAction(
    decision.id,
    decision.projectId,
    () => ({ method: "POST", url: `/api/decisions/${decision.id}/winner`, body: { slotIdeaIds: picked, reason: reason.trim() || undefined } }),
    () => onOpenChange(false),
  );
  const toggle = (id: string, checked: boolean) => setPicked((current) => (checked ? [...new Set([...current, id])] : current.filter((entry) => entry !== id)));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Choose what this room is for</DialogTitle>
          <DialogDescription>Pick up to {limit}. This overrides the vote and is recorded with your name.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-1" aria-label="Uses">
          {all.map((candidate) => (
            <li key={candidate.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border p-2 text-sm">
                <Checkbox checked={picked.includes(candidate.id)} disabled={!picked.includes(candidate.id) && picked.length >= limit} onCheckedChange={(checked) => toggle(candidate.id, checked === true)} />
                <span className="flex-1">{candidate.idea?.title ?? "Removed use"}</span>
                {candidate.state === "declined" && <span className="text-xs text-muted-foreground">set aside</span>}
              </label>
            </li>
          ))}
        </ul>
        <div className="space-y-2">
          <Label htmlFor="uses-reason">Why? (optional)</Label>
          <Textarea id="uses-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={1000} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={picked.length === 0 || pick.isPending} onClick={() => pick.mutate(undefined as never)} data-testid="button-confirm-uses">Save these uses</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PickOneEachDialog({ decision, open, onOpenChange }: { decision: DecisionDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  const initial = () =>
    Object.fromEntries(
      decision.slots.map((slot) => [slot.id, slot.candidates.find((c) => c.state === "won")?.id ?? slot.candidates.find((c) => c.state === "candidate")?.id ?? slot.candidates[0]?.id ?? ""]),
    ) as Record<string, string>;
  const [picks, setPicks] = useState<Record<string, string>>(initial);
  const [reason, setReason] = useState("");
  const pick = useDecisionAction(
    decision.id,
    decision.projectId,
    () => ({ method: "POST", url: `/api/decisions/${decision.id}/winner`, body: { slotIdeaIds: decision.slots.map((slot) => picks[slot.id]), reason: reason.trim() || undefined } }),
    () => onOpenChange(false),
  );
  const complete = decision.slots.every((slot) => picks[slot.id]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Pick the winner</DialogTitle>
          <DialogDescription>Choose one idea in each slot. This overrides the vote and is recorded with your name.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {decision.slots.map((slot) => (
            <fieldset key={slot.id} className="space-y-2">
              <legend className="text-sm font-medium">{decision.slots.length > 1 ? slot.name : "Options"}</legend>
              <RadioGroup value={picks[slot.id] ?? ""} onValueChange={(value) => setPicks((current) => ({ ...current, [slot.id]: value }))}>
                {slot.candidates.map((candidate) => (
                  <label key={candidate.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border p-2 text-sm">
                    <RadioGroupItem value={candidate.id} aria-label={candidate.idea?.title ?? "Removed idea"} />
                    <span className="flex-1">{candidate.idea?.title ?? "Removed idea"}</span>
                    {candidate.state === "declined" && <span className="text-xs text-muted-foreground">set aside</span>}
                  </label>
                ))}
              </RadioGroup>
            </fieldset>
          ))}
          <div className="space-y-2">
            <Label htmlFor="winner-reason">Why? (optional)</Label>
            <Textarea id="winner-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={1000} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!complete || pick.isPending} onClick={() => pick.mutate(undefined as never)} data-testid="button-confirm-winner">Make this the decision</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReopenDialog({ decision, open, onOpenChange }: { decision: DecisionDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [reason, setReason] = useState("");
  const reopen = useDecisionAction(
    decision.id,
    decision.projectId,
    () => ({ method: "POST", url: `/api/decisions/${decision.id}/reopen`, body: { reason: reason.trim() } }),
    () => {
      setReason("");
      onOpenChange(false);
    },
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Reopen this decision</DialogTitle>
          <DialogDescription>
            It goes back to collecting ideas. Any task already created from it keeps its link and is updated when you decide again.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="reopen-reason">Why are you reopening it?</Label>
          <Textarea id="reopen-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={1000} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!reason.trim() || reopen.isPending} onClick={() => reopen.mutate(undefined as never)} data-testid="button-confirm-reopen">Reopen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Turns a decided decision into work: a new task in a phase, or an existing task. */
export function PromoteDialog({ decision, open, onOpenChange }: { decision: DecisionDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [mode, setMode] = useState<"create" | "existing">("create");
  const [phaseId, setPhaseId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [name, setName] = useState(decision.title);
  const { data: phases = [] } = useQuery<Phase[]>({ queryKey: ["/api/projects", decision.projectId, "phases"], enabled: open });
  const { data: tasks = [] } = useQuery<Task[]>({ queryKey: ["/api/projects", decision.projectId, "tasks"], enabled: open });
  const promote = useDecisionAction(
    decision.id,
    decision.projectId,
    () => ({ method: "POST", url: `/api/decisions/${decision.id}/promote`, body: mode === "create" ? { create: { phaseId, name: name.trim() || undefined } } : { taskId } }),
    () => onOpenChange(false),
  );
  const ready = mode === "create" ? Boolean(phaseId) : Boolean(taskId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Turn this decision into work</DialogTitle>
          <DialogDescription>
            {decision.settings.promotion === "per_slot" ? "One task is created for each slot." : "The winning ideas are attached to one task."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <RadioGroup value={mode} onValueChange={(value) => setMode(value as "create" | "existing")} className="grid grid-cols-2 gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border p-2 text-sm"><RadioGroupItem value="create" />New task</label>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border p-2 text-sm"><RadioGroupItem value="existing" />Existing task</label>
          </RadioGroup>
          {mode === "create" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="promote-phase">Phase</Label>
                <Select value={phaseId} onValueChange={setPhaseId}>
                  <SelectTrigger id="promote-phase" className="h-11"><SelectValue placeholder="Choose a phase" /></SelectTrigger>
                  <SelectContent>{phases.filter((phase) => !phase.isArchived).map((phase) => <SelectItem key={phase.id} value={phase.id}>{phase.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="promote-name">Task name</Label>
                <Input id="promote-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={255} className="h-11" />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="promote-task">Task</Label>
              <Select value={taskId} onValueChange={setTaskId}>
                <SelectTrigger id="promote-task" className="h-11"><SelectValue placeholder="Choose a task" /></SelectTrigger>
                <SelectContent>{tasks.filter((task) => !task.isArchived).map((task) => <SelectItem key={task.id} value={task.id}>{task.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!ready || promote.isPending} onClick={() => promote.mutate(undefined as never)} data-testid="button-confirm-promote">{mode === "create" ? "Create task" : "Attach to task"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
