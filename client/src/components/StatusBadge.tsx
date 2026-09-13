import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Clock, XCircle, Hammer } from "lucide-react";

export type Status =
  | "pending"
  | "approved"
  | "in-progress"
  | "in_progress"
  | "completed"
  | "rejected";

interface StatusBadgeProps {
  status: Status;
}

const statusConfig = {
  pending: {
    label: "Pending",
    variant: "secondary" as const,
    icon: Clock,
  },
  approved: {
    label: "Approved",
    variant: "default" as const,
    icon: CheckCircle2,
    className: "bg-accent text-accent-foreground",
  },
  "in-progress": {
    label: "In Progress",
    variant: "default" as const,
    icon: Hammer,
    className: "bg-primary text-primary-foreground",
  },
  completed: {
    label: "Completed",
    variant: "default" as const,
    icon: CheckCircle2,
    className: "bg-chart-3 text-white",
  },
  rejected: {
    label: "Rejected",
    variant: "destructive" as const,
    icon: XCircle,
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const normalizedStatus =
    status === "in_progress"
      ? "in-progress"
      : status;

  const config = statusConfig[normalizedStatus as keyof typeof statusConfig] ?? statusConfig.pending;
  const Icon = config.icon;

  return (
    <Badge 
      variant={config.variant} 
      className={"className" in config ? config.className : undefined}
      data-testid={`badge-status-${normalizedStatus}`}
    >
      <Icon className="h-3 w-3 mr-1" />
      {config.label}
    </Badge>
  );
}
