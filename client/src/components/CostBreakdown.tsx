import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

interface CostItem {
  category: string;
  estimated: number;
  actual: number;
}

interface CostBreakdownProps {
  items: CostItem[];
  title?: string;
}

export function CostBreakdown({ items, title = "Cost Breakdown" }: CostBreakdownProps) {
  const totalEstimated = items.reduce((sum, item) => sum + item.estimated, 0);
  const totalActual = items.reduce((sum, item) => sum + item.actual, 0);
  const percentageSpent = (totalActual / totalEstimated) * 100;

  return (
    <Card data-testid="card-cost-breakdown">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {items.map((item, index) => {
            const isOverBudget = item.actual > item.estimated;
            const itemPercentage = (item.actual / item.estimated) * 100;
            
            return (
              <div 
                key={index} 
                className="space-y-2 pb-3 border-b last:border-0"
                data-testid={`cost-item-${index}`}
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{item.category}</span>
                  <span className={`font-mono ${isOverBudget ? 'text-destructive' : 'text-muted-foreground'}`}>
                    ${item.actual.toLocaleString()} / ${item.estimated.toLocaleString()}
                  </span>
                </div>
                <Progress value={Math.min(itemPercentage, 100)} className="h-1.5" />
              </div>
            );
          })}
        </div>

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
