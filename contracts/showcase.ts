import { z } from "zod";
import { showcaseVideosSchema } from "./showcase-video";

export const showcaseNoteSchema = z.object({
  id: z.string().min(1).max(100),
  anchor: z.string().regex(/^(canvas:showcase|(section|card|vendor|featured|photo):[a-zA-Z0-9_-]+)$/).max(180),
  text: z.string().max(1000),
  // Older published notes predate this field; keep their existing visibility.
  isPublic: z.boolean().default(true),
  style: z.enum(["butter", "rose", "sage", "paper"]),
  // Published notes from before attachment styles use the pin.
  attachment: z.enum(["pin", "magnet", "tape"]).default("pin"),
  font: z.enum(["handwritten", "sans", "serif"]),
  size: z.enum(["small", "medium", "large"]),
  x: z.number().finite().min(0).max(100),
  y: z.number().finite().min(0).max(100),
}).strict();
export const showcaseNotesSchema = z.array(showcaseNoteSchema).max(50).refine(
  notes => new Set(notes.map(note => note.id)).size === notes.length,
  "Note IDs must be unique",
);
export type ShowcaseNote = z.infer<typeof showcaseNoteSchema>;

export const showcaseSections = ["hero", "vendors", "costs", "timeline", "current-progress", "ideas", "featured-items", "progress", "before-after", "footer"] as const;
export const storyTextSchema = z.string().trim().max(2000, "Keep your story under 2,000 characters.").refine(
  text => text.split(/\n\s*\n/).filter(paragraph => paragraph.trim()).length <= 2,
  "Keep your story to one or two paragraphs.",
);
export const showcaseStoriesSchema = z.record(
  z.string().regex(/^(section:(hero|vendors|costs|timeline|current-progress|ideas|featured-items|progress|before-after|footer)|card:[a-zA-Z0-9_-]+)$/),
  storyTextSchema,
);
export const showcaseThemeSchema = z.object({
  palette: z.enum(["forest", "clay", "ocean", "plum"]),
  font: z.enum(["editorial", "modern", "classic"]),
}).strict();
export type ShowcaseTheme = z.infer<typeof showcaseThemeSchema>;
export const showcaseCopySchema = z.object({
  overviewTitle: z.string().max(10000).optional(),
  overviewDescription: z.string().max(10000).optional(),
  timelineTitle: z.string().max(10000).optional(),
  timelineDescription: z.string().max(10000).optional(),
  currentProgressTitle: z.string().max(10000).optional(),
  currentProgressDescription: z.string().max(10000).optional(),
  ideasTitle: z.string().max(10000).optional(),
  ideasDescription: z.string().max(10000).optional(),
  notes: showcaseNotesSchema.optional(),
  videos: showcaseVideosSchema.optional(),
  stories: showcaseStoriesSchema.optional(),
  theme: showcaseThemeSchema.nullable().optional(),
}).strict();
export type ShowcaseCopy = z.infer<typeof showcaseCopySchema>;
