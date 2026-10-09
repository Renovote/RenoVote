import { z } from "zod";

/**
 * Where a product is on its way from "an option" to "on the wall". A product starts as
 * `considering`, becomes `chosen` when its idea wins a decision, and is then moved along
 * by hand as it is ordered, delivered and installed.
 */
export const PURCHASE_STATUSES = ["considering", "chosen", "ordered", "delivered", "installed"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  considering: "Considering",
  chosen: "Chosen",
  ordered: "Ordered",
  delivered: "Delivered",
  installed: "Installed",
};

export const MAX_LEAD_TIME_DAYS = 730;

const optionalText = z.string().trim().max(2000).nullable().optional();

/** The purchase fields a product accepts, shared by create and update. */
export const purchaseFieldsSchema = z.object({
  purchaseStatus: z.enum(PURCHASE_STATUSES).optional(),
  orderedAt: z.coerce.date().nullable().optional(),
  deliveredAt: z.coerce.date().nullable().optional(),
  installedAt: z.coerce.date().nullable().optional(),
  leadTimeDays: z.number().int().min(0).max(MAX_LEAD_TIME_DAYS).nullable().optional(),
  dimensions: optionalText,
  finish: optionalText,
  material: optionalText,
  warrantyNote: optionalText,
  returnPolicy: optionalText,
  batchNote: optionalText,
  spareQuantity: z.number().int().min(0).max(100000).nullable().optional(),
  receiptUrl: z.string().trim().max(2000).nullable().optional(),
});
export type PurchaseFields = z.infer<typeof purchaseFieldsSchema>;

export type OrderByUrgency = "overdue" | "soon" | "ok";

/** A product with the context a purchase list needs. */
export interface PurchaseListItem {
  id: string;
  ideaId: string;
  ideaTitle: string;
  name: string;
  imageUrl: string | null;
  sourceUrl: string | null;
  retailerName: string | null;
  currency: string;
  observedPrice: string | null;
  purchasedPrice: string | null;
  purchaseStatus: PurchaseStatus;
  orderedAt: string | null;
  deliveredAt: string | null;
  installedAt: string | null;
  leadTimeDays: number | null;
  dimensions: string | null;
  finish: string | null;
  material: string | null;
  warrantyNote: string | null;
  returnPolicy: string | null;
  batchNote: string | null;
  spareQuantity: number | null;
  receiptUrl: string | null;
  /** The task this product's idea was promoted to, and when that task starts. */
  taskId: string | null;
  taskName: string | null;
  taskStart: string | null;
  /** The latest sensible day to order: task start minus lead time. Null without both. */
  orderBy: string | null;
  urgency: OrderByUrgency | null;
}
