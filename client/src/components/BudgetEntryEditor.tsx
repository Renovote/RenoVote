import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { InlineProjectField } from "@/components/InlineProjectField";
import { money } from "@/components/ShowcaseBudget";

function invalidateCostQueries() {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = String(query.queryKey[0]);
      return key.startsWith("/api/projects") || key.startsWith("/api/tasks") || key.startsWith("/api/vendors");
    },
  });
}

export function BudgetEntryEditor({ entry }: { entry: { id: string; type: "costItem" | "taskCost"; label: string; amount: number } }) {
  const { toast } = useToast();
  const endpoint = `/api/${entry.type === "taskCost" ? "task-costs" : "cost-items"}/${entry.id}`;

  const update = useMutation({
    mutationFn: (data: Record<string, unknown>) => apiRequest("PATCH", endpoint, data),
    onSuccess: invalidateCostQueries,
    onError: () => toast({ title: "Could not update cost", variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", endpoint),
    onSuccess: invalidateCostQueries,
    onError: () => toast({ title: "Could not delete cost", variant: "destructive" }),
  });

  return (
    <>
      <InlineProjectField
        label={`Amount for ${entry.label}`}
        inputType="number"
        value={String(entry.amount)}
        onSave={(value) => {
          const amount = Number(value);
          if (!Number.isFinite(amount) || amount < 0) return Promise.reject(new Error("Invalid amount"));
          return update.mutateAsync(entry.type === "taskCost" ? { amount } : { actualCost: amount });
        }}
      >
        <span className="tabular-nums">{money(entry.amount)}</span>
      </InlineProjectField>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6"
        aria-label={`Delete ${entry.label}`}
        disabled={remove.isPending}
        onClick={() => {
          if (confirm(`Delete this cost (${entry.label})?`)) remove.mutate();
        }}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </>
  );
}
