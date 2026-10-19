import { and, eq } from "drizzle-orm";
import { showcaseNotesSchema, type ShowcaseNote } from "../contracts/showcase";
import { ideas, projects, tasks } from "@database/schema";

type Titled = { id: string; title?: string | null; name?: string | null };

/**
 * A few sticky notes for the demo's public page, so visitors see the pins,
 * magnets and tape without having to make any. Cards are found by the titles
 * sampleProjectContent seeds; a note whose card is missing is left out rather
 * than pinned to nothing. Every claim restates something the sample project
 * already shows.
 */
export function buildDemoShowcaseNotes(content: { ideas: Titled[]; tasks: Titled[] }): ShowcaseNote[] {
  const idea = (title: string) => content.ideas.find((row) => row.title === title)?.id;
  const task = (name: string) => content.tasks.find((row) => row.name === name)?.id;
  const demolition = idea("Kitchen Demolition Plan");
  const backsplash = idea("Handmade Backsplash Tile");
  const appliances = idea("Appliance Selection");
  const countertops = task("Install Countertops and Backsplash");

  const notes: Array<Omit<ShowcaseNote, "isPublic"> | null> = [
    { id: "demo-note-welcome", anchor: "section:hero", text: "Notes like these can sit on any part of your public page. Pin them, stick them with a magnet, or tape them down.", style: "butter", attachment: "pin", font: "handwritten", size: "medium", x: 72, y: 18 },
    { id: "demo-note-canvas", anchor: "canvas:showcase", text: "Drag a note anywhere you like. It stays where you put it.", style: "paper", attachment: "tape", font: "sans", size: "small", x: 6, y: 8 },
    { id: "demo-note-before-after", anchor: "section:before-after", text: "Same room, before and after.", style: "sage", attachment: "magnet", font: "handwritten", size: "small", x: 78, y: 12 },
    demolition ? { id: "demo-note-demolition", anchor: `card:${demolition}`, text: "Demolition comes first, so everything after it has a clean start.", style: "rose", attachment: "magnet", font: "handwritten", size: "small", x: 80, y: 10 } : null,
    backsplash ? { id: "demo-note-backsplash", anchor: `card:${backsplash}`, text: "Handmade tile. Every piece is a little different, and that is the point.", style: "butter", attachment: "pin", font: "serif", size: "medium", x: 74, y: 14 } : null,
    appliances ? { id: "demo-note-appliances", anchor: `card:${appliances}`, text: "Measure twice before ordering.", style: "paper", attachment: "tape", font: "sans", size: "small", x: 70, y: 8 } : null,
    countertops ? { id: "demo-note-countertops", anchor: `card:${countertops}`, text: "Templating comes first, then the stone is cut.", style: "sage", attachment: "pin", font: "handwritten", size: "small", x: 76, y: 12 } : null,
  ];
  return showcaseNotesSchema.parse(notes.filter(Boolean).map((note) => ({ ...note, isPublic: true })));
}

/**
 * Adds the demo notes to the project's showcase copy. Only when it has no notes
 * yet, so a re-run never duplicates them or overwrites notes someone has edited.
 * Run before the public snapshot is taken, or the snapshot will not carry them.
 */
export async function applyDemoShowcaseNotes(db: any, projectId: string): Promise<boolean> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return false;
  const copy = (project.showcaseCopy ?? {}) as { notes?: unknown[] };
  if (Array.isArray(copy.notes) && copy.notes.length > 0) return false;
  const notes = buildDemoShowcaseNotes({
    ideas: await db.select().from(ideas).where(eq(ideas.projectId, projectId)),
    tasks: await db.select().from(tasks).where(and(eq(tasks.projectId, projectId))),
  });
  if (!notes.length) return false;
  await db.update(projects).set({ showcaseCopy: { ...copy, notes } }).where(eq(projects.id, projectId));
  return true;
}
