import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useDecisionAction } from "@/lib/decisions";
import type { DecisionDto, DecisionSettings } from "@contracts/decisions";

interface DecisionSettingsFormProps {
  decision: DecisionDto;
  canEdit: boolean;
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const capText = (cap: number | null) => (cap === null ? "" : String(cap));
const parseCap = (text: string): number | null => (text.trim() === "" ? null : Math.max(0, Math.floor(Number(text)) || 0));

/** The rules for one decision, chosen by whoever requests it. Every field has a sensible default. */
export function DecisionSettingsForm({ decision, canEdit }: DecisionSettingsFormProps) {
  const [settings, setSettings] = useState<DecisionSettings>(decision.settings);
  const [dueAt, setDueAt] = useState(toLocalInput(decision.dueAt));
  const editable = canEdit && decision.status === "collecting";

  useEffect(() => {
    setSettings(decision.settings);
    setDueAt(toLocalInput(decision.dueAt));
  }, [decision.settings, decision.dueAt, decision.version]);

  const save = useDecisionAction(decision.id, decision.projectId, (body: { settings: DecisionSettings; dueAt: string | null }) => ({
    method: "PATCH",
    url: `/api/decisions/${decision.id}`,
    body,
  }));

  const patch = (changes: Partial<DecisionSettings>) => setSettings((current) => ({ ...current, ...changes }));

  return (
    <form
      className="space-y-5"
      aria-label="Decision settings"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ settings, dueAt: dueAt ? new Date(dueAt).toISOString() : null });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="setting-voters">Who votes</Label>
          <Select value={settings.householdVoters} disabled={!editable} onValueChange={(value) => patch({ householdVoters: value as DecisionSettings["householdVoters"] })}>
            <SelectTrigger id="setting-voters" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="members">Everyone in the project</SelectItem>
              <SelectItem value="contributors">Contributors only (not Viewers)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="setting-deadline">Voting deadline (optional)</Label>
          <Input id="setting-deadline" type="datetime-local" value={dueAt} disabled={!editable} onChange={(event) => setDueAt(event.target.value)} className="h-11" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="setting-target">Shortlist ballot</Label>
          <Select value={settings.ballotTarget} disabled={!editable} onValueChange={(value) => patch({ ballotTarget: value as DecisionSettings["ballotTarget"] })}>
            <SelectTrigger id="setting-target" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ideas">Rate each idea</SelectItem>
              <SelectItem value="combinations">Rate whole combinations</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="setting-deadline-mode">When the deadline passes</Label>
          <Select value={settings.deadlineMode} disabled={!editable} onValueChange={(value) => patch({ deadlineMode: value as DecisionSettings["deadlineMode"] })}>
            <SelectTrigger id="setting-deadline-mode" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="auto_close">Close the round with the votes in</SelectItem>
              <SelectItem value="flag_only">Only mark it overdue</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="setting-late">Late ballots</Label>
          <Select value={settings.lateBallots} disabled={!editable} onValueChange={(value) => patch({ lateBallots: value as DecisionSettings["lateBallots"] })}>
            <SelectTrigger id="setting-late" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="accept">Accept and mark them late</SelectItem>
              <SelectItem value="refuse">Refuse them</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="setting-promotion">When decided, create</Label>
          <Select value={settings.promotion} disabled={!editable} onValueChange={(value) => patch({ promotion: value as DecisionSettings["promotion"] })}>
            <SelectTrigger id="setting-promotion" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="single_task">One task for the decision</SelectItem>
              <SelectItem value="per_slot">One task per slot</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <div>
            <Label htmlFor="setting-private">Keep votes private until a round closes</Label>
            <p className="text-sm text-muted-foreground">Stops early voters from steering everyone else.</p>
          </div>
          <Switch id="setting-private" checked={settings.privateUntilClose} disabled={!editable} onCheckedChange={(checked) => patch({ privateUntilClose: checked })} />
        </div>
        <div className="flex min-h-11 items-center justify-between gap-4">
          <div>
            <Label htmlFor="setting-seed">Start from the scores people already gave</Label>
            <p className="text-sm text-muted-foreground">Their 1 to 10 scores become starting ballots, which they can change.</p>
          </div>
          <Switch id="setting-seed" checked={settings.seedFromScores} disabled={!editable} onCheckedChange={(checked) => patch({ seedFromScores: checked })} />
        </div>
      </div>

      <fieldset className="space-y-3 rounded-lg border p-4" disabled={!editable}>
        <legend className="px-1 text-sm font-medium">Limit strong opinions in the shortlist (optional)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="cap-love">"Love it" per person</Label>
            <Input id="cap-love" inputMode="numeric" placeholder="Unlimited" value={capText(settings.strongStanceCaps.love)} onChange={(event) => patch({ strongStanceCaps: { ...settings.strongStanceCaps, love: parseCap(event.target.value) } })} className="h-11" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cap-cant">"Can't live with it" per person</Label>
            <Input id="cap-cant" inputMode="numeric" placeholder="Unlimited" value={capText(settings.strongStanceCaps.cantLiveWith)} onChange={(event) => patch({ strongStanceCaps: { ...settings.strongStanceCaps, cantLiveWith: parseCap(event.target.value) } })} className="h-11" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cap-scope">Counted</Label>
            <Select value={settings.strongStanceCaps.scope} onValueChange={(value) => patch({ strongStanceCaps: { ...settings.strongStanceCaps, scope: value as "decision" | "slot" } })}>
              <SelectTrigger id="cap-scope" className="h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="decision">Across the decision</SelectItem>
                <SelectItem value="slot">In each slot</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </fieldset>

      {editable && (
        <Button type="submit" disabled={save.isPending} data-testid="button-save-settings">{save.isPending ? "Saving..." : "Save settings"}</Button>
      )}
    </form>
  );
}
