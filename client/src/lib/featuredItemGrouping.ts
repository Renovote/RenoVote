import type { FeaturedItem, Phase, Task } from "@contracts/models";

export interface FeaturedItemGroup {
  id: string;
  phaseIds: string[];
  label: string;
  items: FeaturedItem[];
}

/**
 * Preserves phase boundaries while combining consecutive small phases.
 * A phase is never split, including when it exceeds the target carousel size.
 */
export function groupFeaturedItems(
  items: FeaturedItem[],
  phases: Phase[],
  tasks: Task[],
  smallPhaseLimit = 3,
  targetCarouselSize = 15,
): FeaturedItemGroup[] {
  const taskPhase = new Map(tasks.map((task) => [task.id, task.phaseId]));
  const phaseOrder = new Map(phases.map((phase, index) => [phase.id, index]));
  const buckets = new Map<string, FeaturedItem[]>();

  for (const item of items) {
    const phaseId = item.taskId ? taskPhase.get(item.taskId) : null;
    const key = phaseId && phaseOrder.has(phaseId) ? phaseId : "unassigned";
    buckets.set(key, [...(buckets.get(key) ?? []), item]);
  }

  const ordered = phases
    .filter((phase) => buckets.has(phase.id))
    .sort((a, b) => (phaseOrder.get(a.id) ?? 0) - (phaseOrder.get(b.id) ?? 0))
    .map((phase) => ({ id: phase.id, label: phase.name, items: buckets.get(phase.id) ?? [] }));
  if (buckets.has("unassigned")) ordered.push({ id: "unassigned", label: "Other selections", items: buckets.get("unassigned") ?? [] });

  const groups: FeaturedItemGroup[] = [];
  let pending: typeof ordered = [];
  const flush = () => {
    if (!pending.length) return;
    groups.push({
      id: pending.map((bucket) => bucket.id).join("-"),
      phaseIds: pending.map((bucket) => bucket.id).filter((id) => id !== "unassigned"),
      label: pending.map((bucket) => bucket.label).join(" + "),
      items: pending.flatMap((bucket) => bucket.items),
    });
    pending = [];
  };

  for (const bucket of ordered) {
    if (bucket.items.length > smallPhaseLimit) {
      flush();
      pending = [bucket];
      flush();
      continue;
    }
    const pendingSize = pending.reduce((total, candidate) => total + candidate.items.length, 0);
    if (pending.length && pendingSize + bucket.items.length > targetCarouselSize) flush();
    pending.push(bucket);
  }
  flush();
  return groups;
}
