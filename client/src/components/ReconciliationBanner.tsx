import { useQuery, useMutation } from "@tanstack/react-query";
import { AlertTriangle, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface ReconciliationEvent {
  id: string;
  createdAt: string | null;
  archivedProjects: Array<{ id: string; name: string }>;
  unpublishedProjects: Array<{ id: string; name: string }>;
  archivedItems: Array<{ type: "idea" | "task"; id: string; title: string; projectId: string; projectName: string }>;
}

const QUERY_KEY = ["/api/entitlements/reconciliation-events"];

function summarize(event: ReconciliationEvent): string[] {
  const lines: string[] = [];
  if (event.archivedProjects.length) {
    lines.push(
      `${event.archivedProjects.length === 1 ? "Project" : "Projects"} archived: ${event.archivedProjects.map((p) => p.name).join(", ")}`,
    );
  }
  if (event.unpublishedProjects.length) {
    lines.push(
      `Public showcase turned off: ${event.unpublishedProjects.map((p) => p.name).join(", ")}`,
    );
  }
  if (event.archivedItems.length) {
    const byProject = new Map<string, string[]>();
    for (const item of event.archivedItems) {
      byProject.set(item.projectName, [...(byProject.get(item.projectName) ?? []), item.title]);
    }
    for (const [projectName, titles] of byProject) {
      lines.push(`${titles.length === 1 ? "Item" : "Items"} archived in "${projectName}": ${titles.join(", ")}`);
    }
  }
  return lines;
}

export function ReconciliationBanner() {
  const { data: events } = useQuery<ReconciliationEvent[]>({
    queryKey: QUERY_KEY,
  });

  const acknowledge = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("POST", `/api/entitlements/reconciliation-events/${id}/acknowledge`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  if (!events || events.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3" data-testid="reconciliation-banner">
      {events.map((event) => (
        <Alert key={event.id} variant="destructive" className="relative pr-12">
          <AlertTriangle className="size-4" />
          <AlertTitle>Your plan's limits changed some things</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              {summarize(event).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Nothing was deleted — archived content stays in place and can be restored once you have room under your plan.
            </p>
          </AlertDescription>
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 top-2"
            aria-label="Dismiss"
            disabled={acknowledge.isPending}
            onClick={() => acknowledge.mutate(event.id)}
            data-testid={`button-dismiss-reconciliation-${event.id}`}
          >
            <X className="size-4" />
          </Button>
        </Alert>
      ))}
    </div>
  );
}
