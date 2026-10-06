import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTES,
  SYSTEM_PROMPT,
  collectCommits,
  formatCommits,
  generateNotes,
  previousTag,
} from "../../scripts/release-notes";

describe("release notes", () => {
  it("returns the model's rewrite", async () => {
    const notes = "### Fixed\n- Photos no longer rotate sideways.";
    expect(await generateNotes(["Fix EXIF orientation"], async () => notes)).toBe(notes);
  });

  it("falls back to the standard text when there is nothing to summarise or the model says nothing", async () => {
    const never = async () => {
      throw new Error("should not be called");
    };
    expect(await generateNotes([], never)).toBe(DEFAULT_NOTES);
    expect(await generateNotes(["Add sharing links"], async () => "")).toBe(DEFAULT_NOTES);
    expect(DEFAULT_NOTES).toBe("Improvements and fixes to keep your workspace running smoothly.");
  });

  it("propagates API errors so the CLI can fall back and warn", async () => {
    await expect(generateNotes(["Add sharing links"], async () => { throw new Error("boom"); })).rejects.toThrow("boom");
  });

  it("asks for user-facing wording and tells the model the fallback text", () => {
    expect(SYSTEM_PROMPT).toContain("user-facing");
    expect(SYSTEM_PROMPT).toContain(DEFAULT_NOTES);
  });

  it("sends each distinct subject once and caps the size", () => {
    const formatted = formatCommits([
      "Add sharing links",
      "Add sharing links",
      ...Array.from({ length: 2000 }, (_, i) => `Change number ${i} to the budget page layout`),
    ]);
    expect(formatted.length).toBeLessThanOrEqual(12_000);
    expect(formatted.match(/Add sharing links/g)).toHaveLength(1);
  });

  it("picks the newest release tag before the one being released", () => {
    const tags = ["2026-09-26", "2026-10-01", "2026-10-03", "v1.0.0", "2026-10-05", "2026-10-09"];
    expect(previousTag(tags, "2026-10-05")).toBe("2026-10-03");
    expect(previousTag(tags, "2026-09-26")).toBeNull();
    expect(previousTag([], "2026-10-05")).toBeNull();
  });

  it("collects commit subjects from the repository history", () => {
    // A tag older than every release has no previous release, so this reads recent history.
    const subjects = collectCommits("0001-01-01");
    expect(subjects.length).toBeGreaterThan(0);
    expect(subjects.every((subject) => subject.length > 0)).toBe(true);
  });
});
