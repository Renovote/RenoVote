import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function ensureArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

export function toNumberOrZero(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim() || "0");
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.valueOf()) ? value.valueOf() : 0;
  }
  return 0;
}

export function safeAverage(values: Array<unknown>): number {
  const numericValues = values.map((value) => toNumberOrZero(value));
  const sum = numericValues.reduce((total, current) => total + current, 0);
  return numericValues.length > 0 ? sum / numericValues.length : 0;
}

export function safeVotes(value: unknown): number {
  const votes = Math.round(toNumberOrZero(value));
  return Number.isFinite(votes) ? votes : 0;
}

export function normalizeCostItems<T extends {
  category?: string | null;
  estimated?: unknown;
  actual?: unknown;
  estimatedCost?: unknown;
  actualCost?: unknown;
  receiptUrls?: unknown;
  description?: unknown;
}>(items: Array<T | null | undefined>) {
  return ensureArray(items).map((item, index) => {
    const receipts = ensureArray((item?.receiptUrls as unknown[]) ?? [])
      .map((receipt) => (typeof receipt === "string" ? receipt.trim() : ""))
      .filter((receipt): receipt is string => receipt.length > 0);

    const description = typeof item?.description === "string" && item.description.trim().length > 0
      ? item.description.trim()
      : undefined;

    return {
      category: (item?.category && item.category.trim().length > 0)
        ? item.category
        : `Item ${index + 1}`,
      estimated: toNumberOrZero((item as any)?.estimated ?? item?.estimatedCost),
      actual: toNumberOrZero((item as any)?.actual ?? item?.actualCost),
      receiptUrls: receipts,
      description,
    };
  });
}
