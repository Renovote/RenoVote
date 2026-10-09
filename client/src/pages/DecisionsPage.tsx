import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { CalendarClock, Plus, Vote } from "lucide-react";
import { useProject } from "@/contexts/ProjectContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { OUTCOME_LABELS, STATUS_LABELS } from "@/lib/decisions";
import { ensureArray } from "@/lib/utils";
import type { DecisionListItem } from "@contracts/decisions";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

function DecisionRow({ decision }: { decision: DecisionListItem }) {
  const decided = decision.status === "decided";
  return (
    <Link href={`/decisions/${decision.id}`} data-testid={`link-decision-${decision.id}`} className="block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
      <Card className="transition-shadow hover:shadow-md">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <h3 className="truncate font-semibold">{decision.title}</h3>
            <p className="text-sm text-muted-foreground">
              {decision.candidateCount} {decision.candidateCount === 1 ? "idea" : "ideas"} · {decision.slotCount} {decision.slotCount === 1 ? "slot" : "slots"}
              {decided && decision.outcomeMode ? ` · ${OUTCOME_LABELS[decision.outcomeMode] ?? ""}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {decision.dueAt && !decided && (
              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                {dateFormat.format(new Date(decision.dueAt))}
              </span>
            )}
            <Badge variant={decided ? "secondary" : "default"} data-testid={`badge-decision-status-${decision.id}`}>{STATUS_LABELS[decision.status]}</Badge>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

function NewDecisionDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const create = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const response = await apiRequest("POST", `/api/projects/${projectId}/decisions`, { title: title.trim(), description: description.trim() || null });
      const created = await response.json();
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "decisions"] });
      setOpen(false);
      setTitle("");
      setDescription("");
      navigate(`/decisions/${created.id}`);
    } catch (error) {
      toast({ variant: "destructive", title: "Couldn't create the decision", description: (error as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="button-new-decision"><Plus className="mr-2 h-4 w-4" aria-hidden="true" />New decision</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>New decision</DialogTitle>
          <DialogDescription>Name the choice you need to make. You will add the options next.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="decision-title">What are you deciding?</Label>
            <Input id="decision-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Backsplash tile" maxLength={255} className="h-11" autoFocus />
          </div>
          <div className="space-y-2">
            <Label htmlFor="decision-description">Notes (optional)</Label>
            <Textarea id="decision-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !title.trim()} data-testid="button-create-decision">{busy ? "Creating..." : "Create decision"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function DecisionsPage() {
  const { currentProject, isLoading: loadingProjects } = useProject();
  const { data, isLoading } = useQuery<DecisionListItem[]>({
    queryKey: ["/api/projects", currentProject?.id, "decisions"],
    enabled: !!currentProject,
  });
  const decisions = ensureArray(data);
  const open = decisions.filter((decision) => decision.status !== "decided");
  const decided = decisions.filter((decision) => decision.status === "decided");

  return (
    <div className="journal-page">
      <div className="journal-heading">
        <div>
          <p className="eyebrow">CHOOSE TOGETHER</p>
          <h1>Decisions</h1>
          <p>Narrow your ideas to one choice with the people who live there. Rate the options, see where you agree, and keep a record.</p>
        </div>
        {currentProject && <NewDecisionDialog projectId={currentProject.id} />}
      </div>

      {loadingProjects || isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      ) : decisions.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Vote className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-lg font-semibold">No decisions yet</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              A decision groups a few ideas, such as three tiles, and lets everyone rate them. Add your ideas on the Ideas page first, or start a decision and add them here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          {open.length > 0 && (
            <section aria-labelledby="open-decisions" className="space-y-3">
              <h2 id="open-decisions" className="text-lg font-semibold">Open</h2>
              {open.map((decision) => <DecisionRow key={decision.id} decision={decision} />)}
            </section>
          )}
          {decided.length > 0 && (
            <section aria-labelledby="decided-decisions" className="space-y-3">
              <h2 id="decided-decisions" className="text-lg font-semibold">Decided</h2>
              {decided.map((decision) => <DecisionRow key={decision.id} decision={decision} />)}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
