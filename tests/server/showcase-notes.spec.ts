import { describe, expect, it } from "vitest";
import { showcaseNotesSchema } from "../../contracts/showcase";
import { projectPublicNotes, projectPublicProject } from "../../server/services/public-projection";

const note = { id: "n1", anchor: "section:hero", text: "Welcome home", isPublic: true, style: "butter", font: "serif", size: "medium", x: 20, y: 40 };
describe("showcase note validation and publication", () => {
  it("accepts bounded notes and rejects unsafe or oversized payloads", () => {
    expect(showcaseNotesSchema.safeParse([note]).success).toBe(true);
    for (const invalid of [{ x: -1 }, { y: Infinity }, { text: "x".repeat(1001) }, { style: "url(evil)" }, { attachment: "url(evil)" }, { anchor: "#anything" }, { font: "arbitrary" }, { isPublic: "true" }]) {
      expect(showcaseNotesSchema.safeParse([{ ...note, ...invalid }]).success).toBe(false);
    }
    expect(showcaseNotesSchema.safeParse([note, note]).success).toBe(false);
    expect(showcaseNotesSchema.safeParse(Array.from({ length: 51 }, (_, i) => ({ ...note, id: String(i) }))).success).toBe(false);
    expect(showcaseNotesSchema.parse([{ ...note, isPublic: undefined }])[0].isPublic).toBe(true);
    expect(showcaseNotesSchema.parse([note])[0].attachment).toBe("pin");
    expect(showcaseNotesSchema.parse([{ ...note, attachment: "magnet" }])[0].attachment).toBe("magnet");
    expect(showcaseNotesSchema.parse([{ ...note, attachment: "tape" }])[0].attachment).toBe("tape");
    expect(showcaseNotesSchema.safeParse([{ ...note, anchor: "canvas:showcase" }]).success).toBe(true);
  });
  it("only discloses notes attached to published, visible items", () => {
    const notes = [note, { ...note, id: "n2", anchor: "card:private" }, { ...note, id: "n3", anchor: "card:public" }, { ...note, id: "n4", anchor: "featured:item" }, { ...note, id: "n5", anchor: "photo:task" }, { ...note, id: "n6", isPublic: false }];
    const snapshot = { ideas: [{ id: "private", isPublic: false }, { id: "public", isPublic: true }], tasks: [{ id: "task", isPublic: true }], featuredItems: [{ id: "item", ideaId: "public", isPublic: true }] };
    expect(projectPublicNotes(notes, {}, snapshot).map(n => n.id)).toEqual(["n1", "n3", "n4", "n5"]);
    expect(projectPublicNotes(notes, { showIdeasPublic: false, showTasksPublic: false }, snapshot)).toEqual([{ ...note, attachment: "pin" }]);
    expect(projectPublicNotes([{ ...note, anchor: "section:vendors" }], { showVendorsPublic: false }, snapshot)).toEqual([]);
    expect(projectPublicNotes([{ ...note, anchor: "vendor:v1" }], { showVendorsPublic: true }, { vendors: [{ id: "v1" }] })).toHaveLength(1);
    expect(projectPublicNotes([{ ...note, anchor: "vendor:v1" }], { showVendorsPublic: false }, { vendors: [{ id: "v1" }] })).toEqual([]);
    expect(projectPublicNotes([{ ...note, anchor: "canvas:showcase" }], {}, snapshot)).toHaveLength(1);
    const project = { id: "p", isPublic: true, showcaseCopy: { notes } };
    expect(projectPublicProject(project, {}, snapshot)?.showcaseCopy.notes).toHaveLength(4);
    expect(projectPublicProject({ ...project, isPublic: false }, {}, snapshot)).toBeNull();
  });
});

describe("showcase stories and appearance", () => {
  it("limits stories to two short paragraphs and validates preset choices", async () => {
    const { storyTextSchema, showcaseCopySchema } = await import("../../contracts/showcase");
    expect(storyTextSchema.parse(" One thought.\n\nAnother thought. ")).toBe("One thought.\n\nAnother thought.");
    expect(storyTextSchema.safeParse("One\n\nTwo\n\nThree").success).toBe(false);
    expect(storyTextSchema.safeParse("x".repeat(2001)).success).toBe(false);
    expect(showcaseCopySchema.safeParse({ stories: { "card:idea-1": "A story" }, theme: { palette: "ocean", font: "modern" } }).success).toBe(true);
    expect(showcaseCopySchema.safeParse({ theme: { palette: "url(evil)", font: "modern" } }).success).toBe(false);
  });
  it("filters stories by published visibility and removes paid features from free responses", () => {
    const project = { id: "p", isPublic: true, showcaseCopy: {
      notes: [note], theme: { palette: "clay", font: "classic" },
      stories: { "section:hero": "Our home", "card:private": "Private choice", "card:public": "Shared choice", "section:footer": "Contact story" },
    } };
    const snapshot = { ideas: [{ id: "private", isPublic: false }, { id: "public", isPublic: true }] };
    const result = projectPublicProject(project, { showFooterPublic: false }, snapshot, { showcaseNotes: false, showcasePersonalization: false });
    expect(result?.showcaseCopy).toEqual({ stories: { "section:hero": "Our home", "card:public": "Shared choice" } });
    expect(projectPublicProject(project, {}, snapshot)?.showcaseCopy.theme).toEqual(project.showcaseCopy.theme);
  });
});
