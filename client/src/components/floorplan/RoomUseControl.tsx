import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Vote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { STATUS_LABELS } from "@/lib/decisions";
import { MAX_PROPOSALS_PER_PERSON, MAX_ROOM_USES, type DecisionStatus, type RoomUseSummary } from "@contracts/decisions";
import type { ProjectMemberWithUser } from "@contracts/models";

interface StartDialogProps {
  projectId: string;
  roomId: string;
  roomName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const memberName = (member: ProjectMemberWithUser) =>
  [member.user?.firstName, member.user?.lastName].filter(Boolean).join(" ") || member.user?.name || member.user?.email || "Member";

/** Whoever adds the room says who is asked what it is for, and how many uses to keep. */
function StartRoomUseDialog({ projectId, roomId, roomName, open, onOpenChange }: StartDialogProps) {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { data: members = [] } = useQuery<ProjectMemberWithUser[]>({ queryKey: ["/api/projects", projectId, "members"], enabled: open });
  const [excluded, setExcluded] = useState<string[]>([]);
  const [pickCount, setPickCount] = useState(String(MAX_ROOM_USES));
  const [perPerson, setPerPerson] = useState("5");
  const [busy, setBusy] = useState(false);

  const chosen = members.filter((member) => !excluded.includes(member.userId));
  const start = async () => {
    setBusy(true);
    try {
      // Everyone asked is the default, so only send a list when someone has been left out.
      const body = { pickCount: Number(pickCount), proposalsPerPerson: Number(perPerson), participantUserIds: excluded.length > 0 ? chosen.map((member) => member.userId) : undefined };
      const response = await apiRequest("POST", `/api/projects/${projectId}/rooms/${roomId}/use-decision`, body);
      const decision = await response.json();
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "room-uses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "decisions"] });
      onOpenChange(false);
      navigate(`/decisions/${decision.id}`);
    } catch (error) {
      toast({ variant: "destructive", title: "Couldn't start that", description: (error as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>What is {roomName} for?</DialogTitle>
          <DialogDescription>
            Each person writes what the room must do, then you rate them together and keep the few that matter most.
            Nobody sees anyone else's until voting opens.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Who takes part</legend>
            {members.length === 0 ? (
              <p className="text-sm text-muted-foreground">Everyone on the project.</p>
            ) : (
              <ul className="space-y-1">
                {members.map((member) => (
                  <li key={member.userId}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={!excluded.includes(member.userId)}
                        onCheckedChange={(checked) => setExcluded((current) => (checked === true ? current.filter((id) => id !== member.userId) : [...current, member.userId]))}
                      />
                      {memberName(member)}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="room-use-count">Keep up to</Label>
            <Select value={pickCount} onValueChange={setPickCount}>
              <SelectTrigger id="room-use-count" className="h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: MAX_ROOM_USES }, (_, index) => index + 1).map((count) => (
                  <SelectItem key={count} value={String(count)}>{count} {count === 1 ? "use" : "uses"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">Fewer are kept if fewer have real support.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="room-use-each">Each person can put forward up to</Label>
            <Select value={perPerson} onValueChange={setPerPerson}>
              <SelectTrigger id="room-use-each" className="h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: MAX_PROPOSALS_PER_PERSON }, (_, index) => index + 1).map((count) => (
                  <SelectItem key={count} value={String(count)}>{count} {count === 1 ? "use" : "uses"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy || (members.length > 0 && chosen.length === 0)} onClick={() => void start()} data-testid="button-start-room-use">Start</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** On a floorplan room: what it is for once agreed, where the conversation stands, or a way to start it. */
export function RoomUseControl({ projectId, roomId, roomName }: { projectId: string; roomId: string; roomName: string }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data: summaries = [] } = useQuery<RoomUseSummary[]>({ queryKey: ["/api/projects", projectId, "room-uses"] });
  const { user } = useAuth();
  const { data: members = [] } = useQuery<ProjectMemberWithUser[]>({ queryKey: ["/api/projects", projectId, "members"] });
  // Viewers can follow along but not start one; the server enforces the same rule.
  const myRole = members.find((member) => member.userId === user?.id)?.role;
  const canStart = myRole != null && myRole !== "viewer";
  const summary = summaries.find((entry) => entry.roomId === roomId);
  const decided = summary?.status === "decided";

  return (
    <div className="mt-1 space-y-1 text-xs" data-testid={`room-use-${roomId}`}>
      {summary && decided && summary.uses.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label={`${roomName} is for`}>
          {summary.uses.map((use) => <Badge key={use} variant="secondary" className="font-normal">{use}</Badge>)}
        </div>
      )}
      {summary ? (
        <Link href={`/decisions/${summary.decisionId}`} className="inline-flex min-h-11 items-center gap-1 underline" data-testid={`link-room-use-${roomId}`}>
          <Vote className="h-3 w-3" aria-hidden="true" />
          {decided ? "See how it was decided" : `Deciding what it is for · ${STATUS_LABELS[summary.status as DecisionStatus]}`}
        </Link>
      ) : canStart && (
        <Button variant="ghost" size="sm" className="h-11 px-2 text-xs" onClick={() => setDialogOpen(true)} data-testid={`button-room-use-${roomId}`}>
          <Vote className="mr-1 h-3 w-3" aria-hidden="true" />What is it for?
        </Button>
      )}
      {dialogOpen && <StartRoomUseDialog projectId={projectId} roomId={roomId} roomName={roomName} open={dialogOpen} onOpenChange={setDialogOpen} />}
    </div>
  );
}
