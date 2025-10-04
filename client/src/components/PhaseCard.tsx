import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, type Status } from "./StatusBadge";
import { ProgressBar } from "./ProgressBar";
import { MoreVertical, DollarSign } from "lucide-react";

interface PhaseCardProps {
  id?: string;
  title: string;
  status: Status;
  progress: number;
  estimatedCost: number;
  actualCost: number;
  description?: string;
}

export function PhaseCard({ 
  id,
  title, 
  status, 
  progress, 
  estimatedCost, 
  actualCost,
  description 
}: PhaseCardProps) {
  const isOverBudget = actualCost > estimatedCost;

  return (
    <Card className="hover-elevate transition-all" data-testid={`card-phase-${id || title.toLowerCase().replace(/\s+/g, '-')}`}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
        <div className="flex-1 space-y-1">
          <CardTitle className="text-xl">{title}</CardTitle>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={status} />
          <Button variant="ghost" size="icon" data-testid="button-phase-menu">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      
      <CardContent className="space-y-4">
        <div>
          <div className="flex justify-between text-sm mb-2">
            <span className="text-muted-foreground">Progress</span>
            <span className="font-semibold">{progress}%</span>
          </div>
          <ProgressBar value={progress} />
        </div>
        
        <div className="flex items-center justify-between pt-2 border-t">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <div className="text-sm">
              <span className="text-muted-foreground">Budget: </span>
              <span className="font-mono font-semibold" data-testid="text-estimated-cost">
                ${estimatedCost.toLocaleString()}
              </span>
            </div>
          </div>
          
          <div className="text-sm">
            <span className="text-muted-foreground">Spent: </span>
            <span 
              className={`font-mono font-semibold ${isOverBudget ? 'text-destructive' : 'text-chart-3'}`}
              data-testid="text-actual-cost"
            >
              ${actualCost.toLocaleString()}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
