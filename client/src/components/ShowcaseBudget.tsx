import type { FeaturedItem } from "@contracts/models";
import { useState, type ReactNode } from "react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { motion, useReducedMotion } from "framer-motion";
import { Cell, Label, Pie, PieChart } from "recharts";
import { FeaturedItemCard } from "@/components/FeaturedItemCard";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, Store, Wrench, Package } from "lucide-react";
import { taskSavings } from "@/lib/taskSavings";
import { Accordion, AccordionContent, AccordionItem } from "@/components/ui/accordion";
import { Card, CardContent } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

export interface BudgetGroup {
  id: string;
  name: string;
  isDiy?: boolean;
  diySavings?: number;
  showPrice?: boolean;
  completed?: boolean;
  rows: { id: string; name: string; amount: number; vendorName?: string | null }[];
  products: { item: FeaturedItem; showPrice: boolean }[];
}

export interface BudgetPhase {
  id: string;
  name: string;
  total: number;
  diySavings?: number;
  projectedSavings?: number;
  upcomingCosts?: number;
  groups: BudgetGroup[];
}

export const money = (amount: number) => `${amount < 0 ? "−" : ""}$${Math.abs(amount).toLocaleString()}`;
const phaseColors = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "hsl(var(--chart-4))", "hsl(var(--chart-5))"];

export function ShowcaseBudget({ phases, showPrices, showItems, estimatedBudget, actualBudget, renderRowAmount, renderProduct, renderPhaseEstimate, renderPhaseVariance }: {
  estimatedBudget?: string | null;
  actualBudget?: string | null;
  phases: BudgetPhase[];
  showPrices: boolean;
  showItems: boolean;
  /** Admin-only override: render a row's amount cell (e.g. an inline number editor + delete) instead of plain text. */
  renderRowAmount?: (row: { id: string; name: string; amount: number }) => ReactNode;
  /** Admin-only override: render a priced product instead of the read-only FeaturedItemCard. */
  renderProduct?: (product: { item: FeaturedItem; showPrice: boolean }) => ReactNode;
  /** Admin-only: an editable per-phase estimate shown next to the phase's actual total. Never rendered on the public showcase. */
  renderPhaseEstimate?: (phase: BudgetPhase) => ReactNode;
  /** Admin-only: the phase's variance/remaining-budget stat, shown alongside the estimate and actual. Never rendered on the public showcase. */
  renderPhaseVariance?: (phase: BudgetPhase) => { label: string; value: ReactNode } | null;
}) {
  const [openPhaseId, setOpenPhaseId] = useState("");
  const reduceMotion = useReducedMotion();
  const total = phases.reduce((sum, phase) => sum + phase.total, 0);
  const savings = phases.reduce((sum, phase) => sum + (phase.diySavings || 0), 0);
  const projected = phases.reduce((sum, phase) => sum + (phase.projectedSavings || 0), 0);
  const upcoming = phases.reduce((sum, phase) => sum + (phase.upcomingCosts || 0), 0);
  const activePhase = phases.find((phase) => phase.id === openPhaseId);
  const chartData = phases.flatMap((phase, index) => [
    { id: `${phase.id}-cost`, phaseId: phase.id, name: `${phase.name} · Costs`, value: Math.max(0, phase.total - (phase.upcomingCosts || 0)), fill: phaseColors[index % phaseColors.length], upcoming: false },
    { id: `${phase.id}-upcoming`, phaseId: phase.id, name: `${phase.name} · Upcoming`, value: (phase.upcomingCosts || 0) + (phase.projectedSavings || 0), fill: phaseColors[index % phaseColors.length], upcoming: true },
    { id: `${phase.id}-saved`, phaseId: phase.id, name: `${phase.name} · Confirmed savings`, value: phase.diySavings || 0, fill: "hsl(152 60% 40%)", upcoming: false },
  ]).filter((segment) => segment.value > 0);
  const chartConfig = Object.fromEntries(chartData.map((phase) => [phase.id, { label: phase.name, color: phase.fill }])) satisfies ChartConfig;
  const highlightedAmount = activePhase ? activePhase.total + (activePhase.diySavings || 0) + (activePhase.projectedSavings || 0) : total + savings + projected;
  const highlightedLabel = activePhase?.name ?? "Total shared";

  return (
    <Card data-testid="card-overview-budget" className="overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <CardContent className="pt-4 sm:pt-6">
          {showPrices && (estimatedBudget != null || actualBudget != null) && <dl className="mb-4 flex flex-col gap-2 text-sm">
            {estimatedBudget != null && <div><dt>Estimated project budget</dt><dd>{money(Number(estimatedBudget))}</dd></div>}
            {actualBudget != null && <div><dt>Actual project cost</dt><dd>{money(Number(actualBudget))}</dd></div>}
          </dl>}
          {showPrices && chartData.length > 0 ? <ChartContainer config={chartConfig} className="mx-auto aspect-square h-[min(17rem,70vw)] w-full max-w-[17rem]">
            <PieChart accessibilityLayer>
              <defs><pattern id="budget-upcoming" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="hsl(var(--muted))" /><path d="M0 0v8" stroke="hsl(var(--muted-foreground))" strokeWidth="2" /></pattern></defs>
              <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel formatter={(value, _name, item) => <div className="flex min-w-32 items-center justify-between gap-4"><span className="text-muted-foreground">{item.payload.name}</span><span className="font-mono font-medium tabular-nums">{money(Number(value))}</span></div>} />} />
              <Pie data={chartData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} strokeWidth={0} isAnimationActive={false}>
                {chartData.map((phase) => <Cell key={phase.id} fill={phase.upcoming ? "url(#budget-upcoming)" : phase.fill} opacity={!openPhaseId || phase.phaseId === openPhaseId ? 1 : 0.25} className="transition-opacity duration-200" />)}
                <Label position="center" content={({ viewBox }) => {
                  if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) return null;
                  return <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                    <tspan x={viewBox.cx} dy="-0.2em" className="fill-foreground text-xl font-semibold tabular-nums">{money(highlightedAmount)}</tspan>
                    <tspan x={viewBox.cx} dy="1.6em" className="fill-muted-foreground text-[10px]">{highlightedLabel}</tspan>
                  </text>;
                }} />
              </Pie>
            </PieChart>
          </ChartContainer> : <div className="py-2 text-4xl font-semibold tracking-tight tabular-nums">{showPrices ? money(total) : "Private"}</div>}
          {showPrices && <p className="sr-only" aria-live="polite" data-testid="budget-chart-selection">{highlightedLabel}: {money(highlightedAmount)}</p>}
          {showPrices && <dl className="mt-3 space-y-1 text-sm"><div className="flex justify-between"><dt>Total planned</dt><dd>{money(total + savings + projected)}</dd></div><div className="flex justify-between text-muted-foreground"><dt>Upcoming</dt><dd>{money(upcoming + projected)}</dd></div><div className="flex justify-between text-emerald-600 dark:text-emerald-400"><dt>Confirmed savings</dt><dd>{money(savings)}</dd></div></dl>}
        </CardContent>
        <CardContent className="min-w-0 lg:pt-6">
          {phases.length === 0 ? <p className="py-4 text-sm text-muted-foreground">No shared cost data</p> : (
            <Accordion type="single" collapsible value={openPhaseId} onValueChange={setOpenPhaseId} data-testid="costs-accordion">
              {phases.map((phase, index) => {
                const hasDetails = showItems && phase.groups.length > 0;
                const nameLabel = <span className="flex min-w-0 items-center gap-3 text-left">
                  <span className="text-xs tabular-nums text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 break-words">{phase.name}</span>
                </span>;
                const actualNode = <span className="whitespace-nowrap text-sm font-medium tabular-nums">{showPrices ? money(phase.total) : "—"}</span>;
                const stat = (label: string, value: ReactNode) => (
                  <span className="flex flex-col items-end leading-tight">
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>
                    <span className="whitespace-nowrap">{value}</span>
                  </span>
                );
                const varianceStat = renderPhaseVariance?.(phase);
                const amounts = renderPhaseEstimate ? (
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-1 max-sm:order-3 max-sm:w-full max-sm:justify-between">
                    {stat("Estimated", renderPhaseEstimate(phase))}
                    {stat("Actual", actualNode)}
                    {varianceStat && stat(varianceStat.label, varianceStat.value)}
                  </span>
                ) : (
                  <span className="flex shrink-0 items-center gap-3">{actualNode}</span>
                );
                return <AccordionItem key={phase.id} value={phase.id} className="last:border-b-0">
                  {hasDetails ? (
                    <AccordionPrimitive.Header className="my-1 flex min-h-14 flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 text-foreground hover:bg-muted">
                      <AccordionPrimitive.Trigger data-testid={`button-toggle-phase-${phase.id}`} className="min-w-[8rem] flex-1 py-2 text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:order-1">
                        {nameLabel}
                      </AccordionPrimitive.Trigger>
                      {amounts}
                      <AccordionPrimitive.Trigger aria-label={`Toggle ${phase.name} details`} className="shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&[data-state=open]>svg]:rotate-180 max-sm:order-2">
                        <ChevronDown className="h-4 w-4 transition-transform duration-200" />
                      </AccordionPrimitive.Trigger>
                    </AccordionPrimitive.Header>
                  ) : (
                    <div className="my-1 flex min-h-14 flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 text-sm font-medium">
                      <span className="min-w-[8rem] flex-1">{nameLabel}</span>
                      {amounts}
                    </div>
                  )}
                  {hasDetails && <AccordionContent>
                    {openPhaseId === phase.id && <motion.div
                      initial={reduceMotion ? false : { opacity: 0, y: -10, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 340, damping: 25, mass: 0.75 }}
                      className="flex origin-top flex-col gap-4"
                      data-testid={`task-cost-groups-${phase.id}`}
                    >
                      {phase.groups.map((group) => {
                        const pricesVisible = showPrices && group.showPrice !== false;
                        const material = taskSavings({ status: "completed" }, group.products.filter((product) => product.showPrice).map((product) => product.item)).confirmed;
                        return <section key={group.id} className="min-w-0 border-l-2 border-border/60 pl-3">
                        {group.name && <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 text-sm">
                          <h4 className="min-w-0 font-medium">{group.name}</h4>
                          {Boolean(group.isDiy) && <Badge variant="secondary" className={pricesVisible && (group.diySavings || 0) > 0 ? "gap-1 border-emerald-600/20 bg-emerald-500/10 text-[10px] text-emerald-800 dark:text-emerald-300" : "gap-1 text-[10px]"}><Wrench className="size-3" aria-hidden="true" />{pricesVisible && (group.diySavings || 0) > 0 ? `${group.completed ? "DIY savings" : "Projected DIY savings"} · ${money(group.diySavings!)}` : "DIY"}</Badge>}
                          {pricesVisible && material > 0 && <Badge variant="outline" className="gap-1 border-emerald-600/20 bg-emerald-500/10 text-[10px] text-emerald-800 dark:text-emerald-300"><Package className="size-3" aria-hidden="true" />{group.completed ? "Material savings" : "Projected material savings"} · {money(material)}</Badge>}
                          {pricesVisible && (group.isDiy || material > 0) && group.rows.length === 0 && <span className="ml-auto text-xs tabular-nums">{group.completed ? "Final" : "Expected cost"} <span className="font-semibold">{money(0)}</span></span>}
                        </div>}
                        <dl className="mt-1 text-sm text-muted-foreground">
                          {group.rows.map((row) => <div key={row.id} className="flex items-baseline justify-between gap-2 py-1">
                            <dt className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 break-words">
                              <span className="min-w-0">{row.name}</span>
                              {row.vendorName && (
                                <Badge variant="outline" className="gap-1 text-[10px] font-normal text-muted-foreground">
                                  <Store className="size-3" aria-hidden="true" />
                                  {row.vendorName}
                                </Badge>
                              )}
                            </dt>
                            <dd className="flex shrink-0 items-baseline gap-2">
                              {renderRowAmount ? renderRowAmount(row) : <span className={`tabular-nums ${pricesVisible && row.amount < 0 ? "font-medium text-emerald-700 dark:text-emerald-400" : ""}`}>{pricesVisible ? money(row.amount) : "—"}</span>}
                            </dd>
                          </div>)}
                        </dl>
                        {group.products.length > 0 && <div className="mt-3 flex flex-col gap-2">
                          {group.products.map((product) => renderProduct ? <div key={product.item.id}>{renderProduct(product)}</div> : <FeaturedItemCard key={product.item.id} item={product.item} showPrice={product.showPrice} compact />)}
                        </div>}
                      </section>; })}
                    </motion.div>}
                  </AccordionContent>}
                </AccordionItem>;
              })}
            </Accordion>
          )}
        </CardContent>
      </div>
    </Card>
  );
}
