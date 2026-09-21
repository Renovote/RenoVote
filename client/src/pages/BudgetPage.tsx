import { AddTaskCostDialog } from "@/components/AddTaskCostDialog";
import { BudgetEntryEditor } from "@/components/BudgetEntryEditor";
import { FeaturedItemCard } from "@/components/FeaturedItemCard";
import { ShowcaseBudget, type BudgetPhase } from "@/components/ShowcaseBudget";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion, animate, useMotionValue } from "framer-motion";
import { Plus, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { useProject } from "@/contexts/ProjectContext";
import { useAuth } from "@/hooks/useAuth";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatCurrency as formatCurrencyValue } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { InlineProjectField } from "@/components/InlineProjectField";
import { useToast } from "@/hooks/use-toast";
import type { FeaturedItem, Task } from "@contracts/models";

type BudgetLedgerEntry = {
  id: string;
  type: "costItem" | "taskCost";
  label: string;
  category: string;
  description: string | null;
  amount: number;
  estimated: number | null;
  occurredOn: string | null;
  taskId?: string | null;
  taskName?: string | null;
  vendorId?: string | null;
  vendorName?: string | null;
};

type BudgetPhaseSummary = {
  id: string;
  name: string;
  progress: number | null;
  order: number | null;
  isCompleted: boolean;
  totals: {
    actual: number;
    estimated: number;
    variance: number;
    costItemActual: number;
    taskActual: number;
    phaseEstimate: number;
  };
  categories: string[];
  ledger: BudgetLedgerEntry[];
  sparkline: { date: string | null; total: number }[];
};

type BudgetSummaryResponse = {
  projectId: string;
  generatedAt: string;
  vendors: { id: string; name: string }[];
  categories: string[];
  phases: BudgetPhaseSummary[];
};

type ComputedPhase = BudgetPhaseSummary & {
  filteredLedger: BudgetLedgerEntry[];
  computedTotals: {
    actual: number;
    estimated: number;
    variance: number;
    costItemActual: number;
    taskActual: number;
  };
};

function formatCurrency(value: number, currency = "USD"): string {
  return formatCurrencyValue(Math.round(value) === 0 ? 0 : Math.round(value), currency);
}

/**
 * A phase still in progress has budget "Remaining" (neutral) rather than a
 * final verdict. Once it's done — or for the project-wide total, which never
 * represents a single finished phase — it's a definitive "Under budget"
 * (green) or "Over budget" (red), always shown as a plain positive amount.
 */
function varianceStat(variance: number, allowRemaining: boolean): { label: string; amount: number; colorClass: string } {
  if (allowRemaining) {
    return { label: "Remaining", amount: -variance, colorClass: "text-foreground" };
  }
  if (variance > 0) return { label: "Over budget", amount: variance, colorClass: "text-destructive" };
  return { label: "Under budget", amount: -variance, colorClass: "text-chart-3" };
}

interface AnimatedCurrencyProps {
  value: number;
  currency?: string;
  className?: string;
  "data-testid"?: string;
}

function AnimatedCurrency({ value, currency = "USD", className, "data-testid": dataTestId }: AnimatedCurrencyProps) {
  const motionValue = useMotionValue(value);
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    motionValue.set(displayValue);
    const controls = animate(motionValue, value, {
      duration: 0.55,
      ease: "easeOut",
    });
    const unsubscribe = motionValue.on("change", (latest) => {
      setDisplayValue(latest);
    });
    return () => {
      controls.stop();
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- motionValue is stable
  }, [value]);

  return (
    <span className={className} data-testid={dataTestId}>
      {formatCurrency(displayValue, currency)}
    </span>
  );
}

interface FilterChipProps {
  label: string;
  active: boolean;
  onClick: () => void;
  "data-testid"?: string;
}

function FilterChip({ label, active, onClick, "data-testid": dataTestId }: FilterChipProps) {
  return (
    <motion.button
      layout
      type="button"
      onClick={onClick}
      data-testid={dataTestId}
      whileTap={{ scale: 0.97 }}
      className={cn(
        "px-3 py-1 rounded-full border text-sm transition-colors",
        active
          ? "bg-primary text-primary-foreground border-primary shadow-sm"
          : "bg-muted/40 border-border/70 text-muted-foreground hover:bg-muted"
      )}
    >
      {label}
    </motion.button>
  );
}

function BudgetPricedItemCard({ item, projectId }: { item: FeaturedItem; projectId: string }) {
  const { toast } = useToast();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "featured-items"] });
    queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "budget-summary"] });
  };

  const update = useMutation({
    mutationFn: (data: Partial<FeaturedItem>) => apiRequest("PATCH", `/api/featured-items/${item.id}`, data),
    onSuccess: invalidate,
    onError: () => toast({ title: "Could not save item", variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/featured-items/${item.id}`),
    onSuccess: invalidate,
    onError: () => toast({ title: "Could not delete item", variant: "destructive" }),
  });

  return (
    <FeaturedItemCard
      item={item}
      compact
      onUpdate={(changes) => update.mutateAsync(changes)}
      onDelete={() => {
        if (confirm(`Delete ${item.name}?`)) remove.mutate();
      }}
    />
  );
}

function BudgetPhaseEstimateEditor({ phaseId, rawEstimate, displayEstimate, currency }: { phaseId: string; rawEstimate: number; displayEstimate: number; currency: string }) {
  const { toast } = useToast();

  const update = useMutation({
    mutationFn: (data: { estimatedCost: string }) => apiRequest("PATCH", `/api/phases/${phaseId}`, data),
    onSuccess: () => queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/projects") }),
    onError: () => toast({ title: "Could not save phase estimate", variant: "destructive" }),
  });

  return (
    <InlineProjectField
      label="Phase estimated budget"
      inputType="number"
      value={String(rawEstimate)}
      onSave={(value) => {
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount < 0) return Promise.reject(new Error("Invalid amount"));
        return update.mutateAsync({ estimatedCost: String(amount) });
      }}
    >
      <span className="text-sm font-medium tabular-nums">{formatCurrency(displayEstimate, currency)}</span>
    </InlineProjectField>
  );
}

export default function BudgetPage() {
  const { currentProject, isLoading: loadingProjects } = useProject();
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";
  const checklist = PAGE_CHECKLISTS.BudgetPage;

  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [vendorFilter, setVendorFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const {
    data,
    isLoading: loadingBudget,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<BudgetSummaryResponse>({
    queryKey: [
      "/api/projects",
      currentProject?.id,
      "budget-summary",
      phaseFilter,
      vendorFilter,
      categoryFilter,
    ],
    enabled: Boolean(currentProject?.id),
    queryFn: async () => {
      if (!currentProject?.id) {
        throw new Error("Project not selected");
      }
      const response = await apiRequest(
        "GET",
        `/api/projects/${currentProject.id}/budget-summary`,
      );
      return (await response.json()) as BudgetSummaryResponse;
    },
    retry: 1,
  });

  const { data: tasks = [] } = useQuery<Task[]>({
    queryKey: ["/api/projects", currentProject?.id, "tasks"],
    enabled: Boolean(currentProject?.id),
  });

  const { data: featuredItems = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["/api/projects", currentProject?.id, "featured-items"],
    enabled: Boolean(currentProject?.id),
  });

  useEffect(() => {
    if (!data) return;
    if (phaseFilter !== "all" && !data.phases.some((phase) => phase.id === phaseFilter)) {
      setPhaseFilter("all");
    }
    if (vendorFilter !== "all" && !data.vendors.some((vendor) => vendor.id === vendorFilter)) {
      setVendorFilter("all");
    }
    if (categoryFilter !== "all" && !data.categories.includes(categoryFilter)) {
      setCategoryFilter("all");
    }
  }, [data, phaseFilter, vendorFilter, categoryFilter]);

  const computedPhases = useMemo<ComputedPhase[]>(() => {
    if (!data) return [];

    return data.phases
      .filter((phase) => phaseFilter === "all" || phase.id === phaseFilter)
      .map((phase) => {
        const filteredLedger = phase.ledger.filter((entry) => {
          if (vendorFilter !== "all" && entry.vendorId !== vendorFilter) {
            return false;
          }
          if (categoryFilter !== "all" && entry.category !== categoryFilter) {
            return false;
          }
          return true;
        });

        const actual = filteredLedger.reduce((sum, entry) => sum + entry.amount, 0);
        const costItemActual = filteredLedger
          .filter((entry) => entry.type === "costItem")
          .reduce((sum, entry) => sum + entry.amount, 0);
        const taskActual = actual - costItemActual;
        const estimatedFromLedger = filteredLedger.reduce(
          (sum, entry) => sum + (entry.estimated ?? 0),
          0,
        );
        const estimated = phase.totals.phaseEstimate + estimatedFromLedger;
        const variance = actual - estimated;

        return {
          ...phase,
          filteredLedger,
          computedTotals: {
            actual,
            estimated,
            variance,
            costItemActual,
            taskActual,
          },
        };
      });
  }, [data, phaseFilter, vendorFilter, categoryFilter]);

  const totalEstimated = computedPhases.reduce((sum, phase) => sum + phase.computedTotals.estimated, 0);
  const totalActual = computedPhases.reduce((sum, phase) => sum + phase.computedTotals.actual, 0);
  const totalVariance = totalActual - totalEstimated;
  const totalVarianceStat = varianceStat(totalVariance, false);

  const entryById = useMemo(() => {
    const map = new Map<string, BudgetLedgerEntry>();
    computedPhases.forEach((phase) => phase.filteredLedger.forEach((entry) => map.set(entry.id, entry)));
    return map;
  }, [computedPhases]);

  const computedPhaseById = useMemo(() => new Map(computedPhases.map((phase) => [phase.id, phase])), [computedPhases]);

  const taskPhaseById = useMemo(() => new Map(tasks.map((task) => [task.id, task.phaseId])), [tasks]);

  const chartPhases = useMemo<BudgetPhase[]>(() => {
    return computedPhases.map((phase) => {
      const groups = new Map<string, { id: string; name: string; rows: { id: string; name: string; amount: number; vendorName?: string | null }[] }>();
      for (const entry of phase.filteredLedger) {
        const key = entry.category || entry.label;
        if (!groups.has(key)) groups.set(key, { id: `${phase.id}-${key}`, name: key, rows: [] });
        groups.get(key)!.rows.push({ id: entry.id, name: entry.description || entry.label, amount: entry.amount, vendorName: entry.vendorName });
      }
      const groupList = Array.from(groups.values()).map((group) => ({ ...group, products: [] as { item: FeaturedItem; showPrice: boolean }[] }));

      const phaseItems = featuredItems.filter((item) => item.taskId && taskPhaseById.get(item.taskId) === phase.id);
      if (phaseItems.length > 0) {
        groupList.push({
          id: `${phase.id}-priced-items`,
          name: "Priced items",
          rows: [],
          products: phaseItems.map((item) => ({ item, showPrice: true })),
        });
      }

      return {
        id: phase.id,
        name: phase.name,
        total: phase.computedTotals.actual,
        groups: groupList,
      };
    });
  }, [computedPhases, featuredItems, taskPhaseById]);

  const showSkeleton = loadingProjects || loadingBudget || !data;
  const isRefreshing = isFetching && !loadingBudget && Boolean(data);

  return (
    <div className="flex flex-col gap-6 bg-background px-3 py-4 sm:px-6 sm:py-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Budget</h1>
          <p className="text-muted-foreground">
            See where the money is going, the same view your supporters see on the showcase.
          </p>
        </div>
        {currentProject && (
          <AddTaskCostDialog
            trigger={<Button variant="outline" data-testid="button-add-cost-budget"><Plus className="mr-2 h-4 w-4" />Add cost</Button>}
            projectId={currentProject.id}
          />
        )}
      </div>

      {loadingProjects ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-60 w-full rounded-xl" />
          ))}
        </div>
      ) : !currentProject ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          <p className="mb-4 text-sm">
            Create a project to unlock detailed budget intelligence and ledger drill-downs.
          </p>
          <CreateProjectDialog
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="mr-2 h-4 w-4" />
                Create your first project
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {!showSkeleton && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="budget-stat-tile">
                <p className="budget-stat-label">Total estimated</p>
                <AnimatedCurrency value={totalEstimated} currency={currency} className="budget-stat-value" />
              </div>
              <div className="budget-stat-tile">
                <p className="budget-stat-label">Total actual</p>
                <AnimatedCurrency value={totalActual} currency={currency} className="budget-stat-value" />
              </div>
              <div className="budget-stat-tile">
                <p className="budget-stat-label">{totalVarianceStat.label}</p>
                <span className={`budget-stat-value ${totalVarianceStat.colorClass}`}>
                  {formatCurrency(totalVarianceStat.amount, currency)}
                </span>
              </div>
            </div>
          )}

          <div className="budget-toolbar">
            <div className="budget-toolbar-field">
              <label>Phase</label>
              <div className="flex flex-wrap items-center gap-2">
                <FilterChip
                  label="All phases"
                  active={phaseFilter === "all"}
                  onClick={() => setPhaseFilter("all")}
                  data-testid="chip-phase-all"
                />
                {data?.phases.map((phase) => (
                  <FilterChip
                    key={phase.id}
                    label={phase.name}
                    active={phaseFilter === phase.id}
                    onClick={() => setPhaseFilter(phase.id)}
                    data-testid={`chip-phase-${phase.id}`}
                  />
                ))}
              </div>
            </div>

            <div className="budget-toolbar-field">
              <label>Vendor</label>
              <div className="flex flex-wrap items-center gap-2">
                <FilterChip
                  label="All vendors"
                  active={vendorFilter === "all"}
                  onClick={() => setVendorFilter("all")}
                  data-testid="chip-vendor-all"
                />
                {data?.vendors.map((vendor) => (
                  <FilterChip
                    key={vendor.id}
                    label={vendor.name}
                    active={vendorFilter === vendor.id}
                    onClick={() => setVendorFilter(vendor.id)}
                    data-testid={`chip-vendor-${vendor.id}`}
                  />
                ))}
              </div>
            </div>

            <div className="budget-toolbar-field">
              <label>Category</label>
              <div className="flex flex-wrap items-center gap-2">
                <FilterChip
                  label="All categories"
                  active={categoryFilter === "all"}
                  onClick={() => setCategoryFilter("all")}
                  data-testid="chip-category-all"
                />
                {data?.categories.map((category) => (
                  <FilterChip
                    key={category}
                    label={category}
                    active={categoryFilter === category}
                    onClick={() => setCategoryFilter(category)}
                    data-testid={`chip-category-${category}`}
                  />
                ))}
              </div>
            </div>
          </div>

          {isError && (
            <Alert variant="destructive" data-testid="alert-budget-error">
              <AlertTitle>Budget data unavailable</AlertTitle>
              <AlertDescription className="flex flex-col gap-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {(error as Error)?.message ?? "We couldn't load the latest spend totals."}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetch()}
                  data-testid="button-budget-retry"
                >
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {showSkeleton ? (
            <Skeleton className="h-96 w-full rounded-xl" />
          ) : (
            <div className={cn("transition-opacity", isRefreshing && "opacity-60", isError && "pointer-events-none opacity-40")}>
              <ShowcaseBudget
                estimatedBudget={currentProject.estimatedBudget}
                actualBudget={currentProject.actualBudget}
                showPrices
                showItems
                phases={chartPhases}
                renderRowAmount={(row) => {
                  const entry = entryById.get(row.id);
                  return entry ? <BudgetEntryEditor entry={entry} /> : null;
                }}
                renderProduct={(product) => <BudgetPricedItemCard item={product.item} projectId={currentProject.id} />}
                renderPhaseEstimate={(phase) => {
                  const computed = computedPhaseById.get(phase.id);
                  return computed ? <BudgetPhaseEstimateEditor phaseId={phase.id} rawEstimate={computed.totals.phaseEstimate} displayEstimate={computed.computedTotals.estimated} currency={currency} /> : null;
                }}
                renderPhaseVariance={(phase) => {
                  const computed = computedPhaseById.get(phase.id);
                  if (!computed) return null;
                  const stat = varianceStat(computed.computedTotals.variance, !computed.isCompleted);
                  return {
                    label: stat.label,
                    value: (
                      <span className={`text-sm font-medium tabular-nums ${stat.colorClass}`}>
                        {formatCurrency(stat.amount, currency)}
                      </span>
                    ),
                  };
                }}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
