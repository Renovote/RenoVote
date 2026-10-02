import { showcaseCopySchema, showcaseNotesSchema, showcaseThemeSchema, type ShowcaseCopy } from "../../contracts/showcase";
import type { ShowcaseFeatures } from "../../contracts/entitlements";
import { EntitlementLimitError } from "../entitlements";

/** Partial settings/story edits preserve unrelated copy, notes, and styling. */
export function mergeShowcaseCopy(current: ShowcaseCopy | null | undefined, input: unknown, features: ShowcaseFeatures): ShowcaseCopy {
  const patch = showcaseCopySchema.parse(input);
  if (!features.showcaseVideo && Object.values(patch.videos ?? {}).some(Boolean) && JSON.stringify(patch.videos) !== JSON.stringify(current?.videos)) {
    throw new EntitlementLimitError("Showcase videos are included with Plus and higher plans.");
  }
  if (!features.showcaseNotes && patch.notes?.length && JSON.stringify(patch.notes) !== JSON.stringify(showcaseNotesSchema.safeParse(current?.notes).data)) {
    throw new EntitlementLimitError("Post-it notes are included with Plus and higher plans.");
  }
  if (!features.showcasePersonalization && patch.theme && JSON.stringify(patch.theme) !== JSON.stringify(showcaseThemeSchema.safeParse(current?.theme).data)) {
    throw new EntitlementLimitError("Showcase fonts and colors are included with Plus and higher plans.");
  }
  return {
    ...current, ...patch,
    ...(patch.videos ? { videos: { ...current?.videos, ...patch.videos } } : {}),
    ...(patch.stories ? { stories: { ...current?.stories, ...patch.stories } } : {}),
  };
}
