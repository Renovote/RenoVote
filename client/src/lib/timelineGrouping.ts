export type TimelineGranularity = "day" | "week" | "month" | "year";

const DAY_MS = 86_400_000;

function startOfWeek(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - result.getDay());
  return result;
}

function groupKey(date: Date, unit: TimelineGranularity): string {
  if (unit === "year") return `${date.getFullYear()}`;
  if (unit === "month") return `${date.getFullYear()}-${date.getMonth()}`;
  if (unit === "week") return startOfWeek(date).toISOString().slice(0, 10);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).toISOString().slice(0, 10);
}

function label(date: Date, unit: TimelineGranularity): string {
  if (unit === "year") return date.toLocaleDateString(undefined, { year: "numeric" });
  if (unit === "month") return date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  if (unit === "week") {
    const start = startOfWeek(date);
    const end = new Date(start.getTime() + 6 * DAY_MS);
    const startLabel = start.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const endLabel = end.toLocaleDateString(undefined, { month: start.getMonth() === end.getMonth() ? undefined : "short", day: "numeric" });
    return `${startLabel}–${endLabel}`;
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Selects the finest useful grouping, preferring 3+ distinct labels. */
export function groupTimelineDates(values: Array<string | null | undefined>): {
  granularity: TimelineGranularity;
  labels: Array<string | null>;
} {
  const dates = values.map(value => value ? new Date(value) : null);
  const valid = dates.filter((date): date is Date => !!date && !Number.isNaN(date.getTime()));
  if (!valid.length) return { granularity: "day", labels: dates.map(() => null) };

  const spanDays = (Math.max(...valid.map(date => date.getTime())) - Math.min(...valid.map(date => date.getTime()))) / DAY_MS;
  const preferred: TimelineGranularity = spanDays <= 7 ? "day" : spanDays <= 84 ? "week" : spanDays <= 365 ? "month" : "year";
  const order: TimelineGranularity[] = ["year", "month", "week", "day"];
  let granularity = preferred;
  let index = order.indexOf(preferred);
  while (index < order.length - 1 && new Set(valid.map(date => groupKey(date, granularity))).size < 3) {
    granularity = order[++index];
  }

  return { granularity, labels: dates.map(date => date && !Number.isNaN(date.getTime()) ? label(date, granularity) : null) };
}
