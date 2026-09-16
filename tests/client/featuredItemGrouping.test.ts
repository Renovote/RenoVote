import { describe, expect, test } from "vitest";
import { groupFeaturedItems } from "../../client/src/lib/featuredItemGrouping";
import type { FeaturedItem, Phase, Task } from "../../contracts/models";

const phase = (id: string, name = id) => ({ id, name }) as Phase;
const task = (id: string, phaseId: string) => ({ id, phaseId }) as Task;
const items = (prefix: string, count: number, taskId: string) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, ideaId: `idea-${prefix}`, taskId, name: `${prefix} ${index}` }) as FeaturedItem);

describe("groupFeaturedItems", () => {
  test("merges consecutive phases with three or fewer items", () => {
    const result = groupFeaturedItems(
      [...items("a", 2, "ta"), ...items("b", 3, "tb")],
      [phase("a", "Demo"), phase("b", "Rough-In")],
      [task("ta", "a"), task("tb", "b")],
    );
    expect(result).toHaveLength(1);
    expect(result[0].label).toBe("Demo + Rough-In");
    expect(result[0].items).toHaveLength(5);
  });

  test("does not merge a phase containing more than three items", () => {
    const result = groupFeaturedItems(
      [...items("a", 2, "ta"), ...items("b", 4, "tb"), ...items("c", 1, "tc")],
      [phase("a"), phase("b"), phase("c")],
      [task("ta", "a"), task("tb", "b"), task("tc", "c")],
    );
    expect(result.map((group) => group.items.length)).toEqual([2, 4, 1]);
  });

  test("keeps an oversized phase in one carousel", () => {
    const result = groupFeaturedItems(items("large", 18, "task-large"), [phase("large")], [task("task-large", "large")]);
    expect(result).toHaveLength(1);
    expect(result[0].items).toHaveLength(18);
  });
});
