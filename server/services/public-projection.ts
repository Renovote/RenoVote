import type { ShowcaseFeatures } from "../../contracts/entitlements";
import { isVideoUrl } from "../../contracts/media";
import { showcaseVideosSchema } from "../../contracts/showcase-video";
import { showcaseNoteSchema, showcaseStoriesSchema, showcaseThemeSchema, type ShowcaseNote } from "../../contracts/showcase";
export type PublicItemKind = "phase" | "task" | "idea";
export type PublicField = "price" | "progress" | "dates";

type JsonRecord = Record<string, any>;

export function snapshotArray(value: unknown): JsonRecord[] {
  if (Array.isArray(value)) return value as JsonRecord[];
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function snapshotRecord(value: unknown): JsonRecord {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as JsonRecord;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function publicBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

const globalKeys: Record<PublicField, string> = {
  price: "showPricesPublic",
  progress: "showProgressPublic",
  dates: "showDatesPublic",
};

const overrideKeys: Record<PublicField, string> = {
  price: "showPrice",
  progress: "showProgress",
  dates: "showDates",
};

const categoryKeys: Record<PublicItemKind, string> = {
  phase: "showPhasesPublic",
  task: "showTasksPublic",
  idea: "showIdeasPublic",
};

export function categoryIsPublic(kind: PublicItemKind, settings: JsonRecord = {}): boolean {
  return settings[categoryKeys[kind]] === undefined || publicBoolean(settings[categoryKeys[kind]]);
}

export function fieldIsPublic(field: PublicField, settings: JsonRecord = {}, override?: JsonRecord): boolean {
  const value = override?.[overrideKeys[field]];
  if (value !== undefined && value !== null) return publicBoolean(value);
  const global = settings[globalKeys[field]];
  return global === undefined || publicBoolean(global);
}

function omit(record: JsonRecord, fields: string[]): JsonRecord {
  const projected = { ...record };
  for (const field of fields) delete projected[field];
  return projected;
}

const itemFields: Record<PublicItemKind, string[]> = {
  phase: ["id", "projectId", "name", "description", "status", "progress", "estimatedCost", "actualCost", "order", "startDate", "endDate", "isPublic", "createdAt", "updatedAt"],
  task: ["id", "projectId", "phaseId", "name", "description", "status", "progress", "startDate", "endDate", "dueDate", "completedAt", "featuredPhotoUrl", "isDiy", "diySavings", "isPublic", "createdAt", "updatedAt"],
  idea: ["id", "projectId", "taskId", "title", "description", "imageUrls", "status", "verified", "estimatedCost", "actualCost", "plannedDate", "reportedAt", "isPublic", "createdAt", "updatedAt"],
};

function pick(record: JsonRecord, fields: string[]): JsonRecord {
  return Object.fromEntries(fields.filter(field => Object.hasOwn(record, field)).map(field => [field, record[field]]));
}

export function projectMediaAccess(record: JsonRecord, allowed: boolean): JsonRecord {
  if (allowed) return record;
  const result = { ...record };
  for (const key of ["featuredPhotoUrl", "featuredImageUrl", "startingImageUrl", "photoUrl"]) if (isVideoUrl(result[key])) result[key] = null;
  if (Array.isArray(result.imageUrls)) result.imageUrls = result.imageUrls.filter((url: string) => !isVideoUrl(url));
  return result;
}

export function projectPublicItems(
  kind: PublicItemKind,
  rawItems: unknown,
  rawSettings: unknown,
  rawOverrides: unknown,
): JsonRecord[] {
  const settings = snapshotRecord(rawSettings);
  if (!categoryIsPublic(kind, settings)) return [];
  const overrideId = `${kind}Id`;
  const overrides = snapshotArray(rawOverrides);

  return snapshotArray(rawItems)
    .filter(item => publicBoolean(item.isPublic))
    .map(item => {
      const override = overrides.find(candidate => candidate[overrideId] === item.id);
      let projected = pick(item, itemFields[kind]);
      if (!fieldIsPublic("price", settings, override)) projected = omit(projected, ["estimatedCost", "actualCost", "diySavings"]);
      if (!fieldIsPublic("progress", settings, override)) projected = omit(projected, ["progress"]);
      if (!fieldIsPublic("dates", settings, override)) projected = omit(projected, ["startDate", "endDate", "dueDate", "completedAt", "plannedDate", "reportedAt"]);
      return projected;
    });
}

export function projectPublicProject(rawProject: unknown, settings?: unknown, snapshot?: unknown, features: ShowcaseFeatures = { showcaseNotes: true, showcasePersonalization: true }): JsonRecord | null {
  const project = snapshotRecord(rawProject);
  if (!project.id || !publicBoolean(project.isPublic)) return null;
  return {
    id: project.id,
    name: project.name,
    description: project.description ?? null,
    showcaseCopy: {
      ...(snapshot && features.showcaseVideo && snapshotRecord(project.showcaseCopy).videos ? { videos: Object.fromEntries(Object.entries(showcaseVideosSchema.safeParse(snapshotRecord(project.showcaseCopy).videos).data ?? {}).filter(([anchor, video]) => video && publicShowcaseAnchors(settings, snapshot).has(anchor))) } : {}),
      ...Object.fromEntries(Object.entries(snapshotRecord(project.showcaseCopy)).filter(([key, value]) => ["overviewTitle", "overviewDescription", "timelineTitle", "timelineDescription", "currentProgressTitle", "currentProgressDescription", "ideasTitle", "ideasDescription"].includes(key) && typeof value === "string")),
      ...(snapshot && snapshotRecord(project.showcaseCopy).stories ? { stories: projectPublicStories(snapshotRecord(project.showcaseCopy).stories, settings, snapshot) } : {}),
      ...(snapshot && features.showcasePersonalization && showcaseThemeSchema.safeParse(snapshotRecord(project.showcaseCopy).theme).success ? { theme: showcaseThemeSchema.parse(snapshotRecord(project.showcaseCopy).theme) } : {}),
      ...(snapshot && features.showcaseNotes && snapshotRecord(project.showcaseCopy).notes !== undefined ? { notes: projectPublicNotes(snapshotRecord(project.showcaseCopy).notes, settings, snapshot) } : {}),
    },
    ...(settings && fieldIsPublic("price", snapshotRecord(settings)) ? { estimatedBudget: project.estimatedBudget ?? null, actualBudget: project.actualBudget ?? null } : {}),
    featuredImageUrl: typeof project.featuredImageUrl === "string" && project.featuredImageUrl.trim() && (features.showcaseVideo || !isVideoUrl(project.featuredImageUrl)) ? project.featuredImageUrl : null,
    startingImageUrl: typeof project.startingImageUrl === "string" && project.startingImageUrl.trim() && (features.showcaseVideo || !isVideoUrl(project.startingImageUrl)) ? project.startingImageUrl : null,
  };
}

export function projectPublicSettings(rawSettings: unknown): JsonRecord {
  const settings = snapshotRecord(rawSettings);
  return {
    showPricesPublic: settings.showPricesPublic === undefined ? true : publicBoolean(settings.showPricesPublic),
    showProgressPublic: settings.showProgressPublic === undefined ? true : publicBoolean(settings.showProgressPublic),
    showDatesPublic: settings.showDatesPublic === undefined ? true : publicBoolean(settings.showDatesPublic),
    showPhasesPublic: settings.showPhasesPublic === undefined ? true : publicBoolean(settings.showPhasesPublic),
    showTasksPublic: settings.showTasksPublic === undefined ? true : publicBoolean(settings.showTasksPublic),
    showIdeasPublic: settings.showIdeasPublic === undefined ? true : publicBoolean(settings.showIdeasPublic),
    showVendorsPublic: settings.showVendorsPublic === undefined ? false : publicBoolean(settings.showVendorsPublic),
    showCostItemsPublic: settings.showCostItemsPublic === undefined ? false : publicBoolean(settings.showCostItemsPublic),
    showFloorplanPublic: settings.showFloorplanPublic === undefined ? true : publicBoolean(settings.showFloorplanPublic),
    showFooterPublic: settings.showFooterPublic === undefined ? true : publicBoolean(settings.showFooterPublic),
    heroDisplayMode: settings.heroDisplayMode === "gallery" ? "gallery" : "static",
    footerContactEmail: settings.footerContactEmail ?? null,
    footerInstagramUrl: settings.footerInstagramUrl ?? null,
    footerPinterestUrl: settings.footerPinterestUrl ?? null,
    showRenovoteCredit: settings.showRenovoteCredit === undefined ? true : publicBoolean(settings.showRenovoteCredit),
  };
}

/**
 * Whether a showcase carries the "Powered by RenoVote" link. Plans that include
 * the credit (renovoteBranding, the free plan) always do; elsewhere it is on
 * unless the owner turned it off. Decided when the page is served, so a
 * downgrade brings it back without anyone re-saving a setting.
 */
export function showRenovoteCredit(settings: unknown, renovoteBranding: boolean): boolean {
  return renovoteBranding || snapshotRecord(settings).showRenovoteCredit !== false;
}

export function projectPublicCosts(
  parentKind: "phase" | "task",
  rawParents: unknown,
  rawCosts: unknown,
  rawSettings: unknown,
  rawOverrides: unknown,
): JsonRecord[] {
  const settings = snapshotRecord(rawSettings);
  if (!categoryIsPublic(parentKind, settings)) return [];
  const parentIdKey = `${parentKind}Id`;
  const overrides = snapshotArray(rawOverrides);
  const shareableParentIds = new Set(snapshotArray(rawParents)
    .filter(parent => publicBoolean(parent.isPublic))
    .filter(parent => fieldIsPublic("price", settings, overrides.find(override => override[parentIdKey] === parent.id)))
    .map(parent => parent.id));

  return snapshotArray(rawCosts)
    .filter(cost => shareableParentIds.has(cost[parentIdKey]))
    .map(cost => parentKind === "phase"
      ? ({ id: cost.id, phaseId: cost.phaseId, category: cost.category, description: cost.description ?? null, estimatedCost: cost.estimatedCost, actualCost: cost.actualCost })
      : ({ id: cost.id, taskId: cost.taskId, description: cost.description ?? null, amount: cost.amount, paidDate: cost.paidDate ?? null, vendorId: cost.vendorId ?? null }));
}

export function projectPublicFloorplanRooms(rawRooms: unknown, rawSettings: unknown, publicPhaseIds: Set<string>): JsonRecord[] {
  const settings = snapshotRecord(rawSettings);
  if (settings.showFloorplanPublic !== undefined && !publicBoolean(settings.showFloorplanPublic)) return [];
  return snapshotArray(rawRooms)
    .filter(room => !room.phaseId || publicPhaseIds.has(room.phaseId))
    .map(room => ({ id: room.id, name: room.name, x: room.x, y: room.y, polygon: room.polygon ?? null, color: room.color ?? null, phaseId: room.phaseId ?? null }));
}

/** Notes follow the visibility of their published attachment, including API responses. */
function publicShowcaseAnchors(rawSettings: unknown, rawSnapshot: unknown): Set<string> {
  const settings = snapshotRecord(rawSettings);
  const snapshot = snapshotRecord(rawSnapshot);
  const anchors = new Set(["canvas:showcase", "section:hero", "section:before-after", "photo:project-start"]);
  const sections: Record<string, string> = {
    footer: "showFooterPublic", vendors: "showVendorsPublic", costs: "showPricesPublic", progress: "showProgressPublic",
    timeline: "showPhasesPublic", "current-progress": "showTasksPublic", ideas: "showIdeasPublic", "featured-items": "showIdeasPublic",
  };
  Object.entries(sections).forEach(([section, setting]) => {
    if (setting === "showVendorsPublic" ? publicBoolean(settings[setting]) : settings[setting] === undefined || publicBoolean(settings[setting])) anchors.add(`section:${section}`);
  });
  const ideas = projectPublicItems("idea", snapshot.ideas, settings, []);
  const tasks = projectPublicItems("task", snapshot.tasks, settings, []);
  ideas.forEach(idea => anchors.add(`card:${idea.id}`));
  tasks.forEach(task => { anchors.add(`card:${task.id}`); anchors.add(`photo:${task.id}`); });
  if (publicBoolean(settings.showVendorsPublic)) {
    snapshotArray(snapshot.vendors).forEach(vendor => anchors.add(`vendor:${vendor.id}`));
  }
  const ideaIds = new Set(ideas.map(idea => idea.id));
  snapshotArray(snapshot.featuredItems).forEach(item => {
    if (ideaIds.has(item.ideaId) && publicBoolean(item.isPublic)) anchors.add(`featured:${item.id}`);
  });
  return anchors;
}

export function projectPublicNotes(rawNotes: unknown, rawSettings: unknown, rawSnapshot: unknown): ShowcaseNote[] {
  const anchors = publicShowcaseAnchors(rawSettings, rawSnapshot);
  return snapshotArray(rawNotes).slice(0, 50).flatMap(raw => {
    const result = showcaseNoteSchema.safeParse(raw);
    return result.success && result.data.isPublic && anchors.has(result.data.anchor) ? [result.data] : [];
  });
}


export function projectPublicStories(rawStories: unknown, settings: unknown, snapshot: unknown): Record<string, string> {
  const result = showcaseStoriesSchema.safeParse(snapshotRecord(rawStories));
  if (!result.success) return {};
  const anchors = publicShowcaseAnchors(settings, snapshot);
  return Object.fromEntries(Object.entries(result.data).filter(([anchor, text]) => anchors.has(anchor) && text.trim()));
}
