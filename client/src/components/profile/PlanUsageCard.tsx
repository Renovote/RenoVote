import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { getQueryFn } from "@/lib/queryClient";

interface EntitlementUsageMeter {
  current: number;
  limit: number | null;
}

interface EntitlementUsageSnapshot {
  unlimited: boolean;
  planTier: string;
  activeProjects: EntitlementUsageMeter;
  publicShowcases: EntitlementUsageMeter;
  collaborators: EntitlementUsageMeter;
  storageBytes: EntitlementUsageMeter;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function UsageMeter({ label, meter, format }: { label: string; meter: EntitlementUsageMeter; format?: (n: number) => string }) {
  const fmt = format ?? ((n: number) => String(n));
  const percent = meter.limit ? Math.min(100, (meter.current / meter.limit) * 100) : 0;

  return (
    <div className="space-y-1.5" data-testid={`usage-meter-${label.toLowerCase().replace(/\s+/g, "-")}`}>
      <div className="flex items-center justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground">
          {fmt(meter.current)} {meter.limit !== null ? `/ ${fmt(meter.limit)}` : "· Unlimited"}
        </span>
      </div>
      {meter.limit !== null && <Progress value={percent} />}
    </div>
  );
}

export function PlanUsageCard() {
  const { data, isLoading } = useQuery<EntitlementUsageSnapshot>({
    queryKey: ["/api/entitlements/usage"],
    queryFn: getQueryFn<EntitlementUsageSnapshot>({ on401: "returnNull" }) as any,
  });

  return (
    <Card data-testid="card-plan-usage">
      <CardHeader>
        <CardTitle>Plan &amp; usage</CardTitle>
        <CardDescription>
          {data?.unlimited ? "This instance is unlimited." : `Current plan: ${data?.planTier ?? "..."}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading || !data ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            <UsageMeter label="Active projects" meter={data.activeProjects} />
            <UsageMeter label="Public showcases" meter={data.publicShowcases} />
            <UsageMeter label="Collaborators" meter={data.collaborators} />
            <UsageMeter label="Storage" meter={data.storageBytes} format={formatBytes} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
