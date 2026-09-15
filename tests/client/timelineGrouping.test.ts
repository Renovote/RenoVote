import { describe, expect, it } from "vitest";
import { groupTimelineDates } from "../../client/src/lib/timelineGrouping";

describe("groupTimelineDates", () => {
  it("uses months for a historical range with at least three month groups", () => {
    const result = groupTimelineDates([
      "2026-05-01T12:00:00.000Z",
      "2026-07-01T12:00:00.000Z",
      "2026-09-01T12:00:00.000Z",
    ]);
    expect(result.granularity).toBe("month");
    expect(new Set(result.labels).size).toBe(3);
  });

  it("moves to a finer unit when the preferred grouping has fewer than three labels", () => {
    const result = groupTimelineDates([
      "2026-09-01T12:00:00.000Z",
      "2026-09-08T12:00:00.000Z",
      "2026-09-15T12:00:00.000Z",
    ]);
    expect(result.granularity).toBe("week");
    expect(new Set(result.labels).size).toBe(3);
  });

  it("never selects a grouping larger than one year", () => {
    const result = groupTimelineDates([
      "2023-01-01T12:00:00.000Z",
      "2024-01-01T12:00:00.000Z",
      "2026-01-01T12:00:00.000Z",
    ]);
    expect(result.granularity).toBe("year");
  });
});
