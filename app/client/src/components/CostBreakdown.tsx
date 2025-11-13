import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { normalizeCostItems } from "@/lib/utils";

interface CostItem {
  category: string;
  estimated: number;
  actual: number;
  actualCost?: number;
  receiptUrls?: string[] | null;
  description?: string | null;
}

interface CostBreakdownProps {
  items?: CostItem[];
  title?: string;
  showReceipts?: boolean;
}

export function CostBreakdown({ items = [], title = "Cost Breakdown", showReceipts = false }: CostBreakdownProps) {
  const normalizedItems = normalizeCostItems(items);
  const totalEstimated = normalizedItems.reduce((sum, item) => sum + item.estimated, 0);
  const totalActual = normalizedItems.reduce((sum, item) => sum + item.actual, 0);
  const percentageSpent = totalEstimated === 0 ? 0 : (totalActual / totalEstimated) * 100;

  return (
    <Card data-testid="card-cost-breakdown">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ScrollArea className={showReceipts ? "max-h-64 pr-3" : undefined}>
          <div className="space-y-3">
            {normalizedItems.map((item, index) => {
              const hasEstimate = item.estimated > 0;
              const isOverBudget = hasEstimate ? item.actual > item.estimated : item.actual > 0;
              const itemPercentage = hasEstimate ? (item.actual / item.estimated) * 100 : 0;
              const receipts = item.receiptUrls ?? [];

              return (
                <div
                  key={index}
                  className="space-y-2 pb-3 border-b last:border-0"
                  data-testid={`cost-item-${index}`}
                >
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <div className="flex-1">
                      <span className="block font-medium text-foreground">{item.category}</span>
                      <span className="text-xs text-muted-foreground">
                        Estimated ${item.estimated.toLocaleString()} · Actual ${item.actual.toLocaleString()}
                      </span>
                    </div>
                    {hasEstimate && (
                      <span
                        className={`whitespace-nowrap text-xs font-semibold ${
                          isOverBudget ? "text-destructive" : "text-muted-foreground"
                        }`}
                      >
                        {Math.min(itemPercentage, 999).toFixed(1)}%
                      </span>
                    )}
                  </div>

                  <Progress value={Math.min(itemPercentage, 100)} className="h-1.5" />

                  {item.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed break-words">
                      {item.description}
                    </p>
                  )}

                  {showReceipts && receipts.length > 0 && (
                    <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                      <div className="font-medium text-foreground">Receipts</div>
                      <ul className="space-y-1">
                        {receipts.map((url, receiptIndex) => (
                          <li key={receiptIndex}>
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline decoration-muted-foreground/60 underline-offset-2 hover:text-primary"
                            >
                              View receipt {receiptIndex + 1}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>

        <div className="pt-4 border-t space-y-2">
          <div className="flex items-center justify-between font-semibold">
            <span>Total</span>
            <span className="font-mono" data-testid="text-total-cost">
              ${totalActual.toLocaleString()} / ${totalEstimated.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Budget Used</span>
            <span className={`font-semibold ${percentageSpent > 100 ? 'text-destructive' : 'text-chart-3'}`}>
              {percentageSpent.toFixed(1)}%
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
