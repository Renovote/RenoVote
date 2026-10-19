import { and, eq, notLike } from "drizzle-orm";
import { projects, publishedVersions } from "@database/schema";
import { SHOWCASE_DEFAULT_DESCRIPTION, SHOWCASE_DEFAULT_TITLE } from "@contracts/showcase-defaults";
import { db } from "../db";
import { getEntitlements } from "../entitlements";
import { SANDBOX_PREFIX } from "../config/demo-sandbox-policy";
import { projectPublicProject, showRenovoteCredit } from "./public-projection";

/**
 * What a workspace tells crawlers and agents about its published
 * renovations: the tour page, llms.txt, the sitemap and the tags in each
 * showcase page's head. Everything here is read from the database through the
 * same projection the showcase API uses (public-projection.ts), so what a
 * crawler is told is what the page shows.
 */

export interface PublicShowcase {
  id: string;
  name: string;
  description: string;
  /** As stored: a path or URL the page itself resolves. Null when the project has no featured image. */
  imageUrl: string | null;
  /** A demo visitor's own public copy rather than a published renovation of the workspace. Always false elsewhere. */
  isVisitorCopy: boolean;
  /** Whether the page carries the "Powered by RenoVote" link (plan and owner setting). */
  showCredit: boolean;
}

function toShowcase(project: Record<string, unknown>, ownerId: unknown, settings: unknown): PublicShowcase {
  const name = typeof project.name === "string" && project.name.trim() ? project.name : SHOWCASE_DEFAULT_TITLE;
  const description = typeof project.description === "string" && project.description.trim() ? project.description : SHOWCASE_DEFAULT_DESCRIPTION;
  return {
    id: String(project.id),
    name,
    description,
    imageUrl: typeof project.featuredImageUrl === "string" ? project.featuredImageUrl : null,
    isVisitorCopy: typeof ownerId === "string" && ownerId.startsWith(SANDBOX_PREFIX),
    showCredit: showRenovoteCredit(settings, getEntitlements().renovoteBranding),
  };
}

/** The renovations anyone can open: published, public, and (in the demo) not a visitor's own copy. Sorted by name, so the order is stable. */
export async function listPublicShowcases(): Promise<PublicShowcase[]> {
  const rows: any[] = await (db as any)
    .select({ snapshot: publishedVersions.projectSnapshot, fallback: projects, settings: publishedVersions.visibilitySettings })
    .from(publishedVersions)
    .innerJoin(projects, eq(publishedVersions.projectId, projects.id))
    .where(and(eq(publishedVersions.isLatestPublished, true), eq(projects.isPublic, true), notLike(projects.ownerId, `${SANDBOX_PREFIX}%`)));
  const found: PublicShowcase[] = [];
  for (const row of rows) {
    const project = projectPublicProject(row.snapshot, undefined, undefined, getEntitlements()) ?? projectPublicProject(row.fallback, undefined, undefined, getEntitlements());
    if (project) found.push(toShowcase(project, row.fallback.ownerId, row.settings));
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/** One published showcase, or null when there is none (same rule as GET /api/showcase/:projectId). */
export async function getPublicShowcase(projectId: string): Promise<PublicShowcase | null> {
  const [row] = await (db as any)
    .select({ project: projects, snapshot: publishedVersions.projectSnapshot, settings: publishedVersions.visibilitySettings })
    .from(projects)
    .innerJoin(publishedVersions, and(eq(publishedVersions.projectId, projects.id), eq(publishedVersions.isLatestPublished, true)))
    .where(and(eq(projects.id, projectId), eq(projects.isPublic, true)))
    .limit(1);
  if (!row) return null;
  const project = projectPublicProject(row.snapshot, row.settings, undefined, getEntitlements()) ?? projectPublicProject(row.project, row.settings, undefined, getEntitlements());
  return project ? toShowcase(project, row.project.ownerId, row.settings) : null;
}
