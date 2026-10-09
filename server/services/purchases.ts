import { PURCHASE_STATUSES, type OrderByUrgency, type PurchaseStatus } from "../../contracts/purchases";

const DAY_MS = 24 * 60 * 60 * 1000;
/** An order that has to be placed within this many days is flagged as "soon". */
export const ORDER_SOON_DAYS = 14;

const order = (status: string) => PURCHASE_STATUSES.indexOf(status as PurchaseStatus);

interface Timestamps {
  orderedAt?: Date | null;
  deliveredAt?: Date | null;
  installedAt?: Date | null;
}

/**
 * Works out the timestamps for a status change. Moving forward stamps the new
 * status (unless a date was given); moving backward clears the stamps for the
 * stages that no longer apply, so a product put back to "chosen" does not keep
 * claiming it was delivered.
 */
export function purchaseTimestamps(
  current: { purchaseStatus: string } & Timestamps,
  patch: { purchaseStatus?: string } & Timestamps,
  now: Date,
): Timestamps {
  const next: Timestamps = {};
  const target = patch.purchaseStatus ?? current.purchaseStatus;
  const rank = order(target);
  const stages: Array<[PurchaseStatus, keyof Timestamps]> = [
    ["ordered", "orderedAt"],
    ["delivered", "deliveredAt"],
    ["installed", "installedAt"],
  ];
  for (const [stage, field] of stages) {
    if (patch[field] !== undefined) {
      next[field] = patch[field]; // an explicit date always wins
    } else if (patch.purchaseStatus !== undefined) {
      if (order(stage) > rank) next[field] = null;
      else if (order(stage) === rank && !current[field]) next[field] = now;
    }
  }
  return next;
}

/**
 * The latest day an item can be ordered and still arrive for the task that needs
 * it. Only meaningful while the item is not yet ordered.
 */
export function orderByInfo(input: {
  status: string;
  leadTimeDays: number | null | undefined;
  taskStart: Date | null | undefined;
  now: Date;
}): { orderBy: Date | null; urgency: OrderByUrgency | null } {
  const waiting = input.status === "considering" || input.status === "chosen";
  if (!waiting || input.leadTimeDays == null || !input.taskStart) return { orderBy: null, urgency: null };
  const orderBy = new Date(input.taskStart.getTime() - input.leadTimeDays * DAY_MS);
  const days = (orderBy.getTime() - input.now.getTime()) / DAY_MS;
  return { orderBy, urgency: days < 0 ? "overdue" : days <= ORDER_SOON_DAYS ? "soon" : "ok" };
}
