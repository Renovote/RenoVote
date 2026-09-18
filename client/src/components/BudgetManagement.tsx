import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { Project, Idea, Task, FeaturedItem, Vendor } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ProductPriceEditor } from "@/components/ProductPriceEditor";
import { budgetTotals } from "@contracts/budget";

export function BudgetManagement({ project }: { project: Project }) {
  const [estimated, setEstimated] = useState(project.estimatedBudget ?? "");
  const [actual, setActual] = useState(project.actualBudget ?? "");
  const [costOpen, setCostOpen] = useState(false);
  const { toast } = useToast();
  const { data: ideas = [] } = useQuery<Idea[]>({ queryKey: ["/api/projects", project.id, "ideas"] });
  const { data: tasks = [] } = useQuery<Task[]>({ queryKey: ["/api/projects", project.id, "tasks"] });
  const { data: items = [] } = useQuery<FeaturedItem[]>({ queryKey: ["/api/projects", project.id, "featured-items"] });
  const { data: vendors = [] } = useQuery<Vendor[]>({ queryKey: ["/api/projects", project.id, "vendors"] });
  const totals = budgetTotals(project, ideas);
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/projects/${project.id}`, { estimatedBudget: estimated === "" ? null : estimated, actualBudget: actual === "" ? null : actual }),
    onSuccess: async () => { await queryClient.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith("/api/projects") }); toast({ title: "Budget saved" }); },
    onError: () => toast({ title: "Could not save budget", variant: "destructive" }),
  });
  return <div className="flex flex-col gap-4">
    <Card><CardHeader><CardTitle>Project budget</CardTitle><CardDescription>Set project totals or leave either field blank to use the idea rollup. Manual totals replace, rather than add to, the rollup.</CardDescription></CardHeader><CardContent>
      <form onSubmit={e => { e.preventDefault(); save.mutate(); }}>
        <FieldGroup>
          <Field><FieldLabel htmlFor="estimated-budget">Estimated budget ($)</FieldLabel><Input id="estimated-budget" type="number" min="0" step="0.01" value={estimated} onChange={e => setEstimated(e.target.value)} placeholder={`Automatic: ${totals.calculatedEstimated.toFixed(2)}`} /><FieldDescription>Current: ${totals.estimated.toFixed(2)} · {project.estimatedBudget == null ? "Automatic" : "Manual"}</FieldDescription></Field>
          <Field><FieldLabel htmlFor="actual-budget">Actual project cost ($)</FieldLabel><Input id="actual-budget" type="number" min="0" step="0.01" value={actual} onChange={e => setActual(e.target.value)} placeholder={`Automatic: ${totals.calculatedActual.toFixed(2)}`} /><FieldDescription>Current: ${totals.actual.toFixed(2)} · {project.actualBudget == null ? "Automatic" : "Manual"}</FieldDescription></Field>
          <div className="flex flex-wrap gap-2"><Button disabled={save.isPending}>Save budget</Button><Button type="button" variant="outline" onClick={() => setCostOpen(true)}>Add cost & receipt</Button></div>
        </FieldGroup>
      </form>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Item pricing</CardTitle><CardDescription>Review and confirm observed and purchased prices. Saved item prices remain available on their ideas.</CardDescription></CardHeader><CardContent className="flex flex-col gap-3">{items.length ? items.map(item => <ProductPriceEditor key={`${item.id}:${item.observedPrice}:${item.purchasedPrice}`} item={item} />) : <p>No priced items yet.</p>}</CardContent></Card>
    <Dialog open={costOpen} onOpenChange={setCostOpen}><DialogContent><DialogHeader><DialogTitle>Add cost & receipt</DialogTitle><DialogDescription>Record a cost against a project task.</DialogDescription></DialogHeader><TaskCostForm tasks={tasks} vendors={vendors} onSaved={() => setCostOpen(false)} /></DialogContent></Dialog>
  </div>;
}

function TaskCostForm({ tasks, vendors, onSaved }: { tasks: Task[]; vendors: Vendor[]; onSaved: () => void }) {
  const { toast } = useToast();
  const save = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form); const taskId = data.get("taskId"); data.delete("taskId");
      const response = await fetch(`/api/tasks/${taskId}/costs`, { method: "POST", body: data });
      if (!response.ok) throw new Error("Could not add cost");
    },
    onSuccess: async () => { await queryClient.invalidateQueries(); toast({ title: "Cost saved" }); onSaved(); },
    onError: () => toast({ title: "Could not add cost", variant: "destructive" }),
  });
  return <form onSubmit={e => { e.preventDefault(); save.mutate(e.currentTarget); }}><FieldGroup>
    <Field><FieldLabel htmlFor="cost-task">Task</FieldLabel><select id="cost-task" name="taskId" required className="h-10 rounded-md border bg-background px-3"><option value="">Select a task</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.name}</option>)}</select></Field>
    <Field><FieldLabel htmlFor="cost-description">Description</FieldLabel><Input id="cost-description" name="description" required /></Field>
    <Field><FieldLabel htmlFor="cost-amount">Amount ($)</FieldLabel><Input id="cost-amount" name="amount" type="number" min="0" step="0.01" required /></Field>
    <Field><FieldLabel htmlFor="cost-vendor">Vendor</FieldLabel><select id="cost-vendor" name="vendorId" className="h-10 rounded-md border bg-background px-3"><option value="">No vendor</option>{vendors.map(vendor => <option key={vendor.id} value={vendor.id}>{vendor.businessName}</option>)}</select></Field>
    <Field><FieldLabel htmlFor="cost-receipts">Receipts</FieldLabel><Input id="cost-receipts" name="receipts" type="file" accept="image/*,.pdf" multiple /></Field>
    <Button disabled={save.isPending || !tasks.length}>Save cost</Button>
    {!tasks.length && <p>Create a task before recording a task cost.</p>}
  </FieldGroup></form>;
}
