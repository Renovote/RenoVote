import type { McpToolSpec } from "./tools";

/**
 * The brief view of a list: enough of each row to identify it and act on it, none of the bulk.
 * The help chat gets it by default; an API token gets it only by asking with `detail: "brief"`.
 * A get_* tool is never briefed, so the full item is always one call away.
 */

/** Rows per page when the caller does not say. */
export const DEFAULT_PAGE = 25;
export const MAX_PAGE = 100;
/** Strings in a brief row are cut to about this many characters. */
export const BRIEF_TEXT_CHARS = 140;

export type Detail = "brief" | "full";
export interface ListView {
  detail: Detail;
  limit: number;
  offset: number;
}

/** Audit stamps, who-made-it ids, secrets, and image or file links: nothing a person can use in an answer. */
const DROPPED = /^(createdAt|updatedAt|archivedAt|scrapedAt|reportedAt|createdById|invitedBy|uploadedBy|publishedBy|token|showcaseCopy)$|(image|photo|logo|thumbnail|receipt|floorplan)Urls?$|^(url|images|photos)$/i;

/** A switch that is off is left out of a row, like a null: a missing flag means no. */
const FLAG = /^(is[A-Z]|verified$|show[A-Z]|use[A-Z]|renovoteAffiliate$)/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function briefValue(key: string, value: unknown): unknown {
  if (value === null || value === undefined || value === "") return undefined;
  if ((value === 0 || value === false) && FLAG.test(key)) return undefined;
  // A date is enough for an answer; the time of day is most of a timestamp's length.
  if (typeof value === "string" && TIMESTAMP.test(value)) return value.slice(0, 10);
  if (typeof value === "string") return value.length > BRIEF_TEXT_CHARS ? `${value.slice(0, BRIEF_TEXT_CHARS - 1)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  // A list of ids stays (a task's ideas, an idea's categories); anything bigger is detail.
  if (Array.isArray(value)) {
    const ids = value.length > 0 && value.length <= 20 && value.every((item) => typeof item === "string" && item.length <= 64);
    return ids ? value : undefined;
  }
  return undefined;
}

/** One row, with null, empty and switched-off fields left out (a missing field means there is no value), and timestamps cut to dates. */
export function briefRow(row: unknown, keep?: string[]): unknown {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const source = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of keep ?? Object.keys(source)) {
    if (!keep && DROPPED.test(key)) continue;
    const value = briefValue(key, source[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Which tools return a list the model may page through: every list_* read, and the public showcase's lists. */
export function isListTool(spec: Pick<McpToolSpec, "name" | "method">): boolean {
  return spec.method === "GET" && (spec.name.startsWith("list_") || /^get_public_showcase_(phases|tasks|ideas|vendors|cost_items|task_costs|featured_items|task_photos|floorplan_rooms)$/.test(spec.name));
}

/** Reads `detail`, `limit` and `offset` from a call's arguments. The help chat defaults to brief; a token to full. */
export function readListView(args: Record<string, unknown>, source: "token" | "help-chat"): ListView {
  const detail: Detail = args.detail === "brief" || args.detail === "full" ? args.detail : source === "help-chat" ? "brief" : "full";
  const whole = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isInteger(value) ? Math.min(max, Math.max(min, value)) : fallback;
  return { detail, limit: whole(args.limit, DEFAULT_PAGE, 1, MAX_PAGE), offset: whole(args.offset, 0, 0, Number.MAX_SAFE_INTEGER) };
}

/** The page of a list the model asked for, as brief rows, and how many rows the whole list has. */
export function briefPage(spec: McpToolSpec, rows: unknown[], view: ListView): { rows: unknown[]; total: number; offset: number } {
  const page = rows.slice(view.offset, view.offset + view.limit);
  return { rows: page.map((row) => briefRow(row, spec.brief?.keep)), total: rows.length, offset: view.offset };
}
