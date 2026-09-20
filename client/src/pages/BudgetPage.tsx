import { BudgetEntryEditor } from "@/components/BudgetEntryEditor";
import { BudgetManagement } from "@/components/BudgetManagement";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, animate, useMotionValue } from "framer-motion";
import { Plus, RefreshCw } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { useProject } from "@/contexts/ProjectContext";
import { useAuth } from "@/hooks/useAuth";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { formatCurrency as formatCurrencyValue } from "@/lib/currency";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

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
  filteredSparkline: { date: string | null; total: number }[];
};

function formatCurrency(value: number, currency = "USD"): string {
  return formatCurrencyValue(Math.round(value) === 0 ? 0 : Math.round(value), currency);
}

function buildSparkline(entries: BudgetLedgerEntry[]): { date: string | null; total: number }[] {
  if (!entries.length) {
    return [];
  }
  const sorted = [...entries].sort((a, b) => {
    const left = a.occurredOn ?? "";
    const right = b.occurredOn ?? "";
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });
  let running = 0;
  return sorted.map((entry) => {
    running += entry.amount;
    return { date: entry.occurredOn, total: running };
  });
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

export default function BudgetPage() {
  const { currentProject, isLoading: loadingProjects } = useProject();
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";
  const checklist = PAGE_CHECKLISTS.BudgetPage;

  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [vendorFilter, setVendorFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [activePhaseId, setActivePhaseId] = useState<string | null>(null);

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
        const filteredSparkline = buildSparkline(filteredLedger);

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
          filteredSparkline: filteredSparkline.length ? filteredSparkline : phase.sparkline,
        };
      });
  }, [data, phaseFilter, vendorFilter, categoryFilter]);

  const totalEstimated = computedPhases.reduce((sum, phase) => sum + phase.computedTotals.estimated, 0);
  const totalActual = computedPhases.reduce((sum, phase) => sum + phase.computedTotals.actual, 0);
  const totalVariance = totalActual - totalEstimated;

  useEffect(() => {
    if (!activePhaseId) return;
    if (!computedPhases.some((phase) => phase.id === activePhaseId)) {
      setActivePhaseId(null);
    }
  }, [activePhaseId, computedPhases]);

  const activePhase = computedPhases.find((phase) => phase.id === activePhaseId);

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

      <div>
        <h1 className="text-3xl font-bold">Budget Analysis</h1>
        <p className="text-muted-foreground">
          Track phase-level burn, vendor spend, and task costs in real time.
        </p>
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
          <BudgetManagement key={`${currentProject.id}:${currentProject.estimatedBudget}:${currentProject.actualBudget}`} project={currentProject} />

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
                <p className="budget-stat-label">Variance</p>
                <span className={`budget-stat-value ${totalVariance > 0 ? "text-destructive" : "text-chart-3"}`}>
                  {totalVariance > 0 ? "+" : ""}{formatCurrency(totalVariance, currency)}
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

          <ScrollArea className="-mx-2">
            <div
              className={cn(
                "flex gap-4 pb-4 pl-2 pr-6 transition-opacity", 
                isRefreshing && "opacity-60",
                isError && "opacity-40 pointer-events-none"
              )}
              data-testid="budget-phase-scroll"
            >
              {showSkeleton
                ? Array.from({ length: 3 }).map((_, index) => (
                    <Skeleton key={index} className="h-64 w-[min(320px,calc(100vw-2rem))] rounded-xl" />
                  ))
                : computedPhases.map((phase) => {
                    const variance = phase.computedTotals.variance;
                    const varianceLabel =
                      Math.abs(variance) < 1
                        ? "On track"
                        : variance > 0
                          ? `Over by ${formatCurrency(Math.abs(variance), currency)}`
                          : `Under by ${formatCurrency(Math.abs(variance), currency)}`;
                    const varianceVariant =
                      Math.abs(variance) < 1
                        ? "outline"
                        : variance > 0
                          ? "destructive"
                          : "secondary";

                    const sparklineData =
                      phase.filteredSparkline.length > 0
                        ? phase.filteredSparkline
                        : [{ date: null, total: 0 }];

                    return (
                      <Card
                        key={phase.id}
                        className="w-[min(320px,calc(100vw-2rem))] flex-shrink-0"
                        data-testid={`budget-phase-card-${phase.id}`}
                      >
                        <CardHeader>
                          <CardTitle className="flex items-center justify-between text-lg">
                            <span>{phase.name}</span>
                            <Badge
                              variant={varianceVariant}
                              className="text-xs"
                              data-testid={`badge-variance-${phase.id}`}
                            >
                              {varianceLabel}
                            </Badge>
                          </CardTitle>
                          {phase.progress != null && (
                            <p className="text-xs text-muted-foreground">
                              Progress {Math.round(phase.progress)}%
                            </p>
                          )}
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                            <div>
                              <p className="text-xs uppercase text-muted-foreground">Actual spend</p>
                              <AnimatedCurrency
                                value={phase.computedTotals.actual}
                                currency={currency}
                                className="text-lg font-semibold text-foreground"
                              />
                            </div>
                            <div>
                              <p className="text-xs uppercase text-muted-foreground">Estimated budget</p>
                              <AnimatedCurrency
                                value={phase.computedTotals.estimated}
                                currency={currency}
                                className="text-lg font-semibold text-foreground"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-4 text-sm text-muted-foreground sm:grid-cols-2">
                            <div>
                              <p className="text-xs uppercase">Cost items</p>
                              <AnimatedCurrency
                                value={phase.computedTotals.costItemActual}
                                currency={currency}
                                className="text-base font-medium text-foreground"
                              />
                            </div>
                            <div>
                              <p className="text-xs uppercase">Task spend</p>
                              <AnimatedCurrency
                                value={phase.computedTotals.taskActual}
                                currency={currency}
                                className="text-base font-medium text-foreground"
                              />
                            </div>
                          </div>

                          <div className="h-20 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={sparklineData} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
                                <Area
                                  type="monotone"
                                  dataKey="total"
                                  stroke="hsl(var(--primary))"
                                  fill="hsla(var(--primary),0.15)"
                                  strokeWidth={2}
                                  isAnimationActive={false}
                                />
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>

                          {phase.filteredLedger.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No ledger entries match the current filters.
                            </p>
                          ) : null}

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setActivePhaseId(phase.id)}
                            className="w-full"
                            data-testid={`button-budget-open-ledger-${phase.id}`}
                          >
                            Open ledger
                          </Button>
                        </CardContent>
                      </Card>
                    );
                  })}
            </div>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        </>
      )}

      <Drawer open={Boolean(activePhase)} onOpenChange={(open) => !open && setActivePhaseId(null)}>
        <DrawerContent className="max-h-[90vh]">
          <DrawerHeader>
            <DrawerTitle>{activePhase?.name ?? "Phase ledger"}</DrawerTitle>
            <DrawerDescription>
              Explore the detailed ledger with vendor notes, task spend, and category context.
            </DrawerDescription>
          </DrawerHeader>
          <div className="space-y-4 px-6 pb-6">
            {activePhase ? (
              <>
                <div className="grid grid-cols-1 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs uppercase text-muted-foreground">Actual spend</p>
                    <AnimatedCurrency
                      value={activePhase.computedTotals.actual}
                      currency={currency}
                      className="text-lg font-semibold text-foreground"
                    />
                  </div>
                  <div>
                    <p className="text-xs uppercase text-muted-foreground">Estimated budget</p>
                    <AnimatedCurrency
                      value={activePhase.computedTotals.estimated}
                      currency={currency}
                      className="text-lg font-semibold text-foreground"
                    />
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border">
                  <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.8fr)] gap-3 border-b bg-muted/60 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
                    <span>Entry</span>
                    <span className="text-right">Actual</span>
                    <span className="text-right">Details</span>
                  </div>
                  {activePhase.filteredLedger.length === 0 ? (
                    <div className="px-4 py-6 text-sm text-muted-foreground">
                      No ledger entries match the current filters. Try broadening your selection.
                    </div>
                  ) : (
                    <div className="divide-y">
                      {activePhase.filteredLedger.map((entry) => {
                        const occurredLabel = entry.occurredOn
                          ? dateFormatter.format(new Date(entry.occurredOn))
                          : null;
                        return (
                          <div
                            key={entry.id}
                            className="grid grid-cols-1 gap-2 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.8fr)] sm:gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-foreground">{entry.label}</span>
                                <Badge variant="outline" className="text-[11px] uppercase">
                                  {entry.type === "costItem" ? "Cost item" : "Task cost"}
                                </Badge>
                              </div>
                              {entry.description ? (
                                <p className="text-xs text-muted-foreground">{entry.description}</p>
                              ) : null}
                              {entry.vendorName ? (
                                <p className="text-xs text-muted-foreground">Vendor: {entry.vendorName}</p>
                              ) : null}
                            </div>
                            <div className="font-medium text-foreground sm:text-right">
                              {formatCurrency(entry.amount, currency)}
                              <BudgetEntryEditor entry={entry} />
                            </div>
                            <div className="space-y-1 text-xs text-muted-foreground sm:text-right">
                              {entry.taskName && entry.type === "taskCost" ? (
                                <p>Task: {entry.taskName}</p>
                              ) : null}
                              {occurredLabel ? <p>{occurredLabel}</p> : null}
                              {entry.estimated && entry.type === "costItem" ? (
                                <p>Estimate {formatCurrency(entry.estimated, currency)}</p>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Select a phase to inspect its ledger entries and spending timeline.
              </p>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
