import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDecisionAction } from "@/lib/decisions";
import { MAX_PROPOSALS_PER_PERSON, MAX_ROOM_USES, type DecisionDto } from "@contracts/decisions";
import type { ProjectMemberWithUser } from "@contracts/models";

const memberName = (member: ProjectMemberWithUser) =>
  [member.user?.firstName, member.user?.lastName].filter(Boolean).join(" ") || member.user?.name || member.user?.email || "Member";

/** Changing who is asked, or how many uses to keep, until voting opens. Collaborators only. */
export function RoomUseSettings({ decision }: { decision: DecisionDto }) {
  const { data: members = [] } = useQuery<ProjectMemberWithUser[]>({ queryKey: ["/api/projects", decision.projectId, "members"] });
  const [pickCount, setPickCount] = useState(String(decision.settings.pickCount ?? MAX_ROOM_USES));
  const [perPerson, setPerPerson] = useState(String(decision.settings.proposalsPerPerson));
  const [chosen, setChosen] = useState<string[] | null>(decision.settings.participantUserIds);

  useEffect(() => {
    setPickCount(String(decision.settings.pickCount ?? MAX_ROOM_USES));
    setPerPerson(String(decision.settings.proposalsPerPerson));
    setChosen(decision.settings.participantUserIds);
  }, [decision.settings.pickCount, decision.settings.proposalsPerPerson, decision.settings.participantUserIds, decision.version]);

  const save = useDecisionAction(decision.id, decision.projectId, () => ({
    method: "PATCH",
    url: `/api/decisions/${decision.id}`,
    body: { settings: { pickCount: Number(pickCount), proposalsPerPerson: Number(perPerson), participantUserIds: chosen } },
  }));

  const isChosen = (userId: string) => chosen === null || chosen.includes(userId);
  const toggle = (userId: string, on: boolean) => {
    const current = chosen ?? members.map((member) => member.userId);
    const next = on ? [...new Set([...current, userId])] : current.filter((id) => id !== userId);
    // Everyone ticked is the same as "everyone on the project", including people who join later.
    setChosen(next.length === members.length ? null : next);
  };

  return (
    <form
      className="space-y-5"
      aria-label="Room settings"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined as never);
      }}
    >
      {members.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Who takes part</legend>
          <ul className="space-y-1">
            {members.map((member) => (
              <li key={member.userId}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={isChosen(member.userId)} onCheckedChange={(checked) => toggle(member.userId, checked === true)} />
                  {memberName(member)}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="room-settings-keep">Keep up to</Label>
          <Select value={pickCount} onValueChange={setPickCount}>
            <SelectTrigger id="room-settings-keep" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Array.from({ length: MAX_ROOM_USES }, (_, i) => i + 1).map((count) => <SelectItem key={count} value={String(count)}>{count} {count === 1 ? "use" : "uses"}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="room-settings-each">Each person can put forward up to</Label>
          <Select value={perPerson} onValueChange={setPerPerson}>
            <SelectTrigger id="room-settings-each" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Array.from({ length: MAX_PROPOSALS_PER_PERSON }, (_, i) => i + 1).map((count) => <SelectItem key={count} value={String(count)}>{count} {count === 1 ? "use" : "uses"}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Button type="submit" disabled={save.isPending || (chosen !== null && chosen.length === 0)} data-testid="button-save-room-settings">
        {save.isPending ? "Saving..." : "Save settings"}
      </Button>
    </form>
  );
}
