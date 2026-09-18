import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";

export function BudgetEntryEditor({ entry }: { entry: { id: string; type: "costItem" | "taskCost"; label: string; description: string | null; amount: number; estimated: number | null } }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const save = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const values = new FormData(form);
      return apiRequest("PATCH", `/api/${entry.type === "taskCost" ? "task-costs" : "cost-items"}/${entry.id}`, {
        description: values.get("description"),
        ...(entry.type === "taskCost" ? { amount: values.get("amount") } : { actualCost: values.get("amount"), estimatedCost: values.get("estimated") }),
      });
    },
    onSuccess: async () => { await queryClient.invalidateQueries(); setOpen(false); toast({ title: "Cost updated" }); },
    onError: () => toast({ title: "Could not update cost", variant: "destructive" }),
  });
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="outline">Edit cost</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Edit cost</DialogTitle><DialogDescription>{entry.label}</DialogDescription></DialogHeader>
    <form onSubmit={e => { e.preventDefault(); save.mutate(e.currentTarget); }}><FieldGroup>
      <Field><FieldLabel htmlFor={`entry-description-${entry.id}`}>Description</FieldLabel><Input id={`entry-description-${entry.id}`} name="description" defaultValue={entry.description ?? ""} required /></Field>
      <Field><FieldLabel htmlFor={`entry-amount-${entry.id}`}>Actual cost ($)</FieldLabel><Input id={`entry-amount-${entry.id}`} name="amount" type="number" min="0" step="0.01" defaultValue={entry.amount} required /></Field>
      {entry.type === "costItem" && <Field><FieldLabel htmlFor={`entry-estimate-${entry.id}`}>Estimated cost ($)</FieldLabel><Input id={`entry-estimate-${entry.id}`} name="estimated" type="number" min="0" step="0.01" defaultValue={entry.estimated ?? 0} required /></Field>}
      <Button disabled={save.isPending}>Save cost</Button>
    </FieldGroup></form>
  </DialogContent></Dialog>;
}
