import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Phase, Task, Vendor } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";

/** Shared "add an expense" flow: the one place vendor + task + amount get linked, usable from the task card, the vendor card, and the budget page. */
export function AddTaskCostDialog({ trigger, projectId, defaultTaskId, defaultVendorId }: {
  trigger: ReactNode;
  projectId: string;
  defaultTaskId?: string;
  defaultVendorId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [taskId, setTaskId] = useState(defaultTaskId ?? "");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [vendorId, setVendorId] = useState(defaultVendorId ?? "");
  const { toast } = useToast();
  const { data: tasks = [] } = useQuery<Task[]>({ queryKey: ["/api/projects", projectId, "tasks"], enabled: open });
  const { data: vendors = [] } = useQuery<Vendor[]>({ queryKey: ["/api/projects", projectId, "vendors"], enabled: open && !defaultVendorId });
  const { data: phases = [] } = useQuery<Phase[]>({ queryKey: ["/api/projects", projectId, "phases"], enabled: open });
  const phaseNameById = new Map(phases.map((phase) => [phase.id, phase.name]));

  const reset = () => {
    setTaskId(defaultTaskId ?? "");
    setDescription("");
    setAmount("");
    setVendorId(defaultVendorId ?? "");
  };

  const save = useMutation({
    mutationFn: () => apiRequest("POST", `/api/tasks/${taskId}/costs`, {
      description,
      amount,
      vendorId: (defaultVendorId ?? vendorId) || null,
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = String(query.queryKey[0]);
          return key.startsWith("/api/projects") || key.startsWith("/api/tasks") || key.startsWith("/api/vendors");
        },
      });
      toast({ title: "Cost added" });
      setOpen(false);
      reset();
    },
    onError: () => toast({ title: "Could not add cost", variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) reset(); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent data-testid="dialog-add-task-cost">
        <DialogHeader>
          <DialogTitle>Add cost</DialogTitle>
          <DialogDescription>Record a cost against a task, optionally linked to a vendor.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="cost-task">Task</FieldLabel>
              <select id="cost-task" required value={taskId} onChange={(event) => setTaskId(event.target.value)} className="h-10 rounded-md border bg-background px-3" data-testid="select-cost-task">
                <option value="" disabled>Select a task</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.name}{phaseNameById.get(task.phaseId) ? ` — ${phaseNameById.get(task.phaseId)}` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="cost-description">Description</FieldLabel>
              <Input id="cost-description" required value={description} onChange={(event) => setDescription(event.target.value)} data-testid="input-cost-description" />
            </Field>
            <Field>
              <FieldLabel htmlFor="cost-amount">Amount</FieldLabel>
              <Input id="cost-amount" type="number" min="0" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} data-testid="input-cost-amount" />
            </Field>
            {!defaultVendorId && (
              <Field>
                <FieldLabel htmlFor="cost-vendor">Vendor</FieldLabel>
                <select id="cost-vendor" value={vendorId} onChange={(event) => setVendorId(event.target.value)} className="h-10 rounded-md border bg-background px-3" data-testid="select-cost-vendor">
                  <option value="">No vendor</option>
                  {vendors.map((vendor) => (
                    <option key={vendor.id} value={vendor.id}>{vendor.businessName}</option>
                  ))}
                </select>
              </Field>
            )}
            <Button disabled={save.isPending || !tasks.length} data-testid="button-save-task-cost">Save cost</Button>
            {!tasks.length && <p className="text-sm text-muted-foreground">Create a task before recording a cost.</p>}
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
