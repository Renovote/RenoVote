import { z, ZodEffects, ZodObject, type ZodTypeAny } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { isListTool } from "./brief";
import {
  insertAddressSchema,
  insertCategorySchema,
  insertCostItemSchema,
  insertFeaturedItemSchema,
  insertFloorplanRoomSchema,
  insertIdeaVisibilityOverrideSchema,
  insertPhaseSchema,
  insertPhaseVisibilityOverrideSchema,
  insertProjectSchema,
  insertProjectVisibilitySettingsSchema,
  insertTaskCostSchema,
  insertTaskPhotoSchema,
  insertTaskSchema,
  insertTaskVisibilityOverrideSchema,
  insertVendorSchema,
} from "@database/schema";
import {
  createDecisionSchema,
  promoteSchema,
  reopenSchema,
  roomUseSchema,
  saveBallotSchema,
  setSlotIdeasSchema,
  setWinnerSchema,
  slotSchema,
  updateDecisionSchema,
} from "../../contracts/decisions";

/**
 * The MCP tools: an allowlist of the app's own REST routes. A tool call is made as
 * an internal request to the route (see ./dispatch.ts), so the route's validation,
 * project-role checks, plan limits and archived-project rules all apply unchanged.
 * The `body` schemas here only describe the arguments to the model; the route is
 * what actually validates them, so the two cannot disagree about what is allowed.
 *
 * Adding a tool is adding a line here. tests/server/mcp-coverage.spec.ts walks
 * every route the app registers and fails if one is neither a tool nor listed in
 * MCP_EXCLUDED with a reason, so a new route cannot quietly be left out.
 */
export interface McpToolSpec {
  name: string;
  description: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The route, with `:name` placeholders filled from the tool's arguments. */
  path: string;
  /** Only a self-hosted workspace has this route; elsewhere the tool is not offered. */
  selfHostOnly?: boolean;
  /** Some routes read a multipart form rather than JSON. */
  encoding?: "json" | "form";
  /** Describes the JSON body to the model. */
  body?: ZodTypeAny;
  /** Cuts a bulky response down before it reaches the model. */
  summarize?: (data: unknown) => unknown;
  /** The fields a brief list row keeps, in order, when the generic rule (drop audit stamps, image links and nested data) is not enough. */
  brief?: { keep: string[] };
  /** Ends or removes something; clients may ask before running it. */
  destructive?: boolean;
  /** Removes the thing for good although an archive tool exists for it; the help chat may not call it. */
  permanent?: boolean;
  /** Irreversible: the call is refused unless it carries `confirm: true`, which a model should only send after asking the person. */
  requireConfirm?: boolean;
  /** A file upload: the file arrives as base64 in `file` and is sent to the route as this multipart field; `body` holds the other fields. */
  upload?: { field: string; optional?: boolean };
}

/** Largest file a tool call may carry, after decoding. MCP carries JSON, so bigger files belong in the app. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const id = z.string().min(1).max(64);
const money = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).describe("Amount like 1250 or 1250.50");
const isPublicBody = z.object({ isPublic: z.boolean() });
const reason = z.string().max(1000).optional();
const memberRole = z.enum(["owner", "manager", "collaborator", "viewer"]);
const invitationBody = z.object({ email: z.string().email(), role: memberRole.optional() });
const profileBody = z.object({
  name: z.string().min(1).max(200),
  firstName: z.string().max(100).nullable(),
  lastName: z.string().max(100).nullable(),
  profileImageUrl: z.string().max(2048).nullable(),
  preferredCurrency: z.string().length(3),
  imageCompression: z.boolean().nullable(),
}).partial();
const emailTemplateBody = z.object({ subject: z.string(), heading: z.string(), bodyText: z.string(), ctaLabel: z.string().max(100) }).partial();

/** An app schema for describing a body: drop the fields the server sets, make the rest optional for edits. */
function doc(schema: ZodTypeAny, options: { omit?: string[]; partial?: boolean } = {}): ZodTypeAny {
  let current: ZodTypeAny = schema;
  while (current instanceof ZodEffects) current = current._def.schema;
  if (!(current instanceof ZodObject)) return current;
  let object = current as ZodObject<any>;
  if (options.omit?.length) object = object.omit(Object.fromEntries(options.omit.map((key) => [key, true])) as never);
  return options.partial ? object.partial() : object;
}

const ID_NOTES: Record<string, string> = {
  projectId: "Project id, from list_projects",
  phaseId: "Phase id, from list_phases",
  taskId: "Task id, from list_tasks",
  ideaId: "Idea id, from list_ideas",
  decisionId: "Decision id, from list_decisions",
  addressId: "Address id, from list_addresses",
};

const t = (spec: McpToolSpec): McpToolSpec => spec;

/** A published version carries a full copy of the showcase; the model needs the version, not the copy. */
function versionSummary(data: unknown): unknown {
  const one = (version: unknown) => {
    if (!version || typeof version !== "object" || Array.isArray(version)) return version;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(version)) {
      // On SQLite and D1 a JSON column can arrive as text; count it the same way.
      let listed: unknown = value;
      if (typeof value === "string" && value.length > 300 && /^[\[{]/.test(value)) {
        try {
          listed = JSON.parse(value);
        } catch {
          listed = value;
        }
      }
      if (Array.isArray(listed)) out[`${key}Count`] = listed.length;
      else if (listed && typeof listed === "object") continue;
      else if (typeof listed === "string" && listed.length > 300) continue;
      else out[key] = listed;
    }
    return out;
  };
  return Array.isArray(data) ? data.map(one) : one(data);
}

export const MCP_TOOLS: McpToolSpec[] = [
  // ============================ Reads ===========================================
  t({ name: "list_addresses", description: "Addresses (properties) you can open.", method: "GET", path: "/api/addresses" }),
  t({ name: "list_address_floorplans", description: "Floorplan images uploaded for an address.", method: "GET", path: "/api/addresses/:addressId/floorplans" }),
  t({ name: "list_projects", description: "Your projects; start here for a project id.", method: "GET", path: "/api/projects", brief: { keep: ["id","addressId","name","description","estimatedBudget","actualBudget","contingencyPercent","isDefault","isPublic","isArchived"] } }),
  t({ name: "get_project", description: "One project's details.", method: "GET", path: "/api/projects/:projectId" }),
  t({ name: "get_visibility_settings", description: "Project's showcase visibility settings.", method: "GET", path: "/api/projects/:projectId/visibility-settings" }),
  t({ name: "list_published_versions", description: "Published showcase versions, as counts only.", method: "GET", path: "/api/projects/:projectId/published-versions", summarize: versionSummary }),
  t({ name: "get_latest_published_version", description: "Live showcase version, as counts only.", method: "GET", path: "/api/projects/:projectId/published-versions/latest", summarize: versionSummary }),
  t({ name: "get_changes_summary", description: "Changes since the last publish.", method: "GET", path: "/api/projects/:projectId/changes-summary" }),
  t({ name: "list_draft_snapshots", description: "Saved draft snapshots of the project.", method: "GET", path: "/api/projects/:projectId/draft-snapshots" }),
  t({ name: "list_room_uses", description: "What each room is for, or its open vote.", method: "GET", path: "/api/projects/:projectId/room-uses" }),
  t({ name: "list_featured_items", description: "Products featured across a project's ideas.", method: "GET", path: "/api/projects/:projectId/featured-items" }),
  t({ name: "list_project_task_photos", description: "All task photos in a project.", method: "GET", path: "/api/projects/:projectId/task-photos" }),
  t({ name: "list_project_cost_items", description: "All cost items in a project.", method: "GET", path: "/api/projects/:projectId/cost-items" }),
  t({ name: "get_floorplan_background", description: "Floorplan background image for a project.", method: "GET", path: "/api/projects/:projectId/floorplan-background" }),
  t({ name: "list_phases", description: "Project's phases, in order.", method: "GET", path: "/api/projects/:projectId/phases" }),
  t({ name: "list_phase_tasks", description: "Tasks in one phase.", method: "GET", path: "/api/phases/:phaseId/tasks" }),
  t({ name: "list_phase_ideas", description: "Ideas attached to one phase.", method: "GET", path: "/api/phases/:phaseId/ideas" }),
  t({ name: "list_phase_cost_items", description: "Cost items in one phase.", method: "GET", path: "/api/phases/:phaseId/cost-items" }),
  t({ name: "list_tasks", description: "Project's tasks with phase, status and progress.", method: "GET", path: "/api/projects/:projectId/tasks", brief: { keep: ["id","phaseId","name","description","status","progress","startDate","endDate","isDiy","diySavings","isPublic","isArchived"] } }),
  t({ name: "get_task", description: "One task.", method: "GET", path: "/api/tasks/:taskId" }),
  t({ name: "list_task_costs", description: "Costs recorded against a task.", method: "GET", path: "/api/tasks/:taskId/costs" }),
  t({ name: "list_task_photos", description: "Task's photos.", method: "GET", path: "/api/tasks/:taskId/photos" }),
  t({ name: "list_task_rooms", description: "Floorplan rooms a task is linked to.", method: "GET", path: "/api/tasks/:taskId/rooms" }),
  t({ name: "list_task_ideas", description: "Ideas a decision promoted onto a task.", method: "GET", path: "/api/tasks/:taskId/ideas" }),
  t({ name: "list_ideas", description: "Project's ideas with scores, verified flag and cost.", method: "GET", path: "/api/projects/:projectId/ideas", brief: { keep: ["id","title","description","kind","status","verified","estimatedCost","actualCost","plannedDate","taskIds","myScore","scoreAverage","scoreCount","categoryIds","roomIds","isPublic","isArchived"] } }),
  t({ name: "list_verified_ideas", description: "Only the verified ideas in a project.", method: "GET", path: "/api/projects/:projectId/verified-ideas" }),
  t({ name: "list_categories", description: "Project's idea categories.", method: "GET", path: "/api/projects/:projectId/categories" }),
  t({ name: "list_vendors", description: "Project's vendors.", method: "GET", path: "/api/projects/:projectId/vendors" }),
  t({ name: "list_vendor_costs", description: "Costs paid to one vendor.", method: "GET", path: "/api/vendors/:vendorId/costs" }),
  t({ name: "list_purchases", description: "Project's purchases.", method: "GET", path: "/api/projects/:projectId/purchases", brief: { keep: ["id","ideaId","ideaTitle","name","retailerName","currency","observedPrice","purchasedPrice","purchaseStatus","orderedAt","deliveredAt","installedAt","leadTimeDays","taskId","taskName","taskStart","orderBy","urgency"] } }),
  t({ name: "get_budget_summary", description: "Budget by phase: estimated, actual, variance.", method: "GET", path: "/api/projects/:projectId/budget-summary" }),
  t({ name: "get_budget_health", description: "Whether the project is on budget.", method: "GET", path: "/api/projects/:projectId/budget-health" }),
  t({ name: "list_floorplan_rooms", description: "Rooms drawn on a project's floorplan.", method: "GET", path: "/api/projects/:projectId/floorplan-rooms" }),
  t({ name: "list_phase_visibility_overrides", description: "Per-phase showcase visibility overrides.", method: "GET", path: "/api/projects/:projectId/phase-visibility-overrides" }),
  t({ name: "list_idea_visibility_overrides", description: "Per-idea showcase visibility overrides.", method: "GET", path: "/api/projects/:projectId/idea-visibility-overrides" }),
  t({ name: "list_task_visibility_overrides", description: "Per-task showcase visibility overrides.", method: "GET", path: "/api/projects/:projectId/task-visibility-overrides" }),
  t({ name: "get_phase_visibility_override", description: "One phase's showcase visibility override.", method: "GET", path: "/api/phases/:phaseId/visibility-override" }),
  t({ name: "get_idea_visibility_override", description: "One idea's showcase visibility override.", method: "GET", path: "/api/ideas/:ideaId/visibility-override" }),
  t({ name: "get_task_visibility_override", description: "One task's showcase visibility override.", method: "GET", path: "/api/tasks/:taskId/visibility-override" }),
  t({ name: "list_decisions", description: "Project's decisions and their state.", method: "GET", path: "/api/projects/:projectId/decisions", brief: { keep: ["id","kind","roomId","title","status","currentRound","dueAt","outcomeMode","decidedAt","slotCount","candidateCount"] } }),
  t({ name: "get_decision", description: "One decision with its slots and candidate ideas.", method: "GET", path: "/api/decisions/:decisionId" }),
  t({ name: "list_decision_events", description: "Decision's history.", method: "GET", path: "/api/decisions/:decisionId/events" }),
  t({ name: "get_decision_ballot", description: "Your own ballot for a decision.", method: "GET", path: "/api/decisions/:decisionId/ballot" }),
  t({ name: "get_decision_results", description: "Results of a decision's voting.", method: "GET", path: "/api/decisions/:decisionId/results" }),

  // ===================== Writes (contributor role) ===============================
  // ---- Addresses
  t({ name: "create_address", description: "Add an address (property).", method: "POST", path: "/api/addresses", body: doc(insertAddressSchema, { omit: ["userId"] }) }),
  t({ name: "update_address", description: "Change an address you own.", method: "PATCH", path: "/api/addresses/:addressId", body: doc(insertAddressSchema, { omit: ["userId"], partial: true }) }),
  t({ name: "archive_address", description: "Archive an address you own, with its projects.", method: "POST", path: "/api/addresses/:addressId/archive", destructive: true }),
  t({ name: "unarchive_address", description: "Restore an archived address.", method: "POST", path: "/api/addresses/:addressId/unarchive" }),
  t({ name: "set_default_address", description: "Make an address your default.", method: "POST", path: "/api/addresses/:addressId/set-default" }),

  // ---- Projects
  t({ name: "create_project", description: "Create a project at an address.", method: "POST", path: "/api/projects", body: doc(insertProjectSchema, { omit: ["ownerId"] }) }),
  t({ name: "update_project", description: "Change a project's details.", method: "PATCH", path: "/api/projects/:projectId", body: doc(insertProjectSchema, { omit: ["ownerId", "addressId"], partial: true }) }),
  t({ name: "archive_project", description: "Archive a project (owner or manager).", method: "POST", path: "/api/projects/:projectId/archive", destructive: true }),
  t({ name: "unarchive_project", description: "Restore an archived project (owner or manager).", method: "POST", path: "/api/projects/:projectId/unarchive" }),
  t({ name: "set_default_project", description: "Make a project the default for its address.", method: "POST", path: "/api/projects/:projectId/set-default" }),
  t({ name: "set_project_visibility", description: "Show or hide a project's public showcase.", method: "PATCH", path: "/api/projects/:projectId/visibility", body: isPublicBody }),
  t({ name: "update_visibility_settings", description: "Change a project's showcase visibility settings.", method: "PUT", path: "/api/projects/:projectId/visibility-settings", body: doc(insertProjectVisibilitySettingsSchema, { omit: ["projectId"], partial: true }) }),
  t({ name: "publish_project", description: "Publish the project's showcase as a new version.", method: "POST", path: "/api/projects/:projectId/publish", body: z.object({ description: z.string().max(500).optional() }) }),
  t({ name: "create_snapshot", description: "Save a snapshot of the project as it is now.", method: "POST", path: "/api/projects/:projectId/snapshot", body: z.object({ description: z.string().max(500).optional() }) }),
  t({ name: "rollback_to_version", description: "Roll the showcase back to a published version.", method: "POST", path: "/api/projects/:projectId/rollback/:versionId", destructive: true }),
  t({ name: "create_draft_snapshot", description: "Save a draft snapshot to come back to.", method: "POST", path: "/api/projects/:projectId/draft-snapshots", body: z.object({ name: z.string().max(200).optional(), description: z.string().max(500).optional() }).passthrough() }),
  t({ name: "delete_draft_snapshot", description: "Delete a saved draft snapshot.", method: "DELETE", path: "/api/projects/:projectId/draft-snapshots/:snapshotId", destructive: true }),

  // ---- Phases
  t({ name: "create_phase", description: "Add a phase to a project.", method: "POST", path: "/api/phases", body: doc(insertPhaseSchema) }),
  t({ name: "update_phase", description: "Change a phase's details.", method: "PATCH", path: "/api/phases/:phaseId", body: doc(insertPhaseSchema, { omit: ["projectId"], partial: true }) }),
  t({ name: "archive_phase", description: "Archive a phase.", method: "POST", path: "/api/phases/:phaseId/archive", destructive: true }),
  t({ name: "unarchive_phase", description: "Restore an archived phase.", method: "POST", path: "/api/phases/:phaseId/unarchive" }),
  t({ name: "delete_phase", permanent: true, description: "Permanently delete a phase; prefer archive_phase.", method: "DELETE", path: "/api/phases/:phaseId", destructive: true }),
  t({ name: "set_phase_visibility", description: "Show or hide a phase publicly.", method: "PATCH", path: "/api/phases/:phaseId/visibility", body: isPublicBody }),
  t({ name: "set_phase_visibility_override", description: "Set a phase's own visibility rules.", method: "PUT", path: "/api/phases/:phaseId/visibility-override", body: doc(insertPhaseVisibilityOverrideSchema, { omit: ["phaseId"], partial: true }) }),
  t({ name: "clear_phase_visibility_override", description: "Clear a phase's own visibility rules.", method: "DELETE", path: "/api/phases/:phaseId/visibility-override", destructive: true }),
  t({ name: "bulk_set_idea_visibility", description: "Show or hide all of a phase's ideas publicly.", method: "POST", path: "/api/phases/:phaseId/ideas/bulk-visibility", body: isPublicBody }),

  // ---- Tasks
  t({ name: "create_task", description: "Add a task to a phase.", method: "POST", path: "/api/tasks", body: doc(insertTaskSchema) }),
  t({ name: "update_task", description: "Change a task's details.", method: "PATCH", path: "/api/tasks/:taskId", body: doc(insertTaskSchema, { omit: ["projectId"], partial: true }) }),
  t({ name: "archive_task", description: "Archive a task (it can be unarchived).", method: "POST", path: "/api/tasks/:taskId/archive", destructive: true }),
  t({ name: "unarchive_task", description: "Restore an archived task.", method: "POST", path: "/api/tasks/:taskId/unarchive" }),
  t({ name: "delete_task", permanent: true, description: "Permanently delete a task. Prefer archive_task.", method: "DELETE", path: "/api/tasks/:taskId", destructive: true }),
  t({ name: "set_task_visibility", description: "Show or hide a task publicly.", method: "PATCH", path: "/api/tasks/:taskId/visibility", body: isPublicBody }),
  t({ name: "set_task_visibility_override", description: "Set a task's own visibility rules.", method: "PUT", path: "/api/tasks/:taskId/visibility-override", body: doc(insertTaskVisibilityOverrideSchema, { omit: ["taskId"], partial: true }) }),
  t({ name: "clear_task_visibility_override", description: "Clear a task's own visibility rules.", method: "DELETE", path: "/api/tasks/:taskId/visibility-override", destructive: true }),
  t({ name: "add_task_cost", description: "Record a cost against a task.", method: "POST", path: "/api/tasks/:taskId/costs", body: doc(insertTaskCostSchema, { omit: ["taskId"] }) }),
  t({ name: "update_task_cost", description: "Change a task cost.", method: "PATCH", path: "/api/task-costs/:taskCostId", body: doc(insertTaskCostSchema, { omit: ["taskId"], partial: true }) }),
  t({ name: "delete_task_cost", description: "Delete a task cost.", method: "DELETE", path: "/api/task-costs/:taskCostId", destructive: true }),
  t({ name: "link_task_room", description: "Link a task to a floorplan room.", method: "POST", path: "/api/tasks/:taskId/rooms", body: z.object({ roomId: id.describe("Room id, from list_floorplan_rooms") }) }),
  t({ name: "unlink_task_room", description: "Clear a link between a task and a room.", method: "DELETE", path: "/api/task-rooms/:taskRoomId", destructive: true }),
  t({ name: "update_task_photo", description: "Change a task photo's caption or flags.", method: "PATCH", path: "/api/task-photos/:photoId", body: doc(insertTaskPhotoSchema, { omit: ["taskId"], partial: true }) }),
  t({ name: "delete_task_photo", description: "Delete a task photo.", method: "DELETE", path: "/api/task-photos/:photoId", destructive: true }),

  // ---- Ideas
  t({
    name: "create_idea", description: "Add an idea to a project.", method: "POST", path: "/api/ideas", encoding: "form",
    body: z.object({ projectId: id, title: z.string().min(1).max(255), description: z.string().max(5000).optional(), estimatedCost: money.optional(), imageUrl: z.string().url().optional().describe("A photo link to attach"), isPublic: z.boolean().optional() }),
  }),
  t({
    name: "update_idea", description: "Change an idea's details.", method: "PATCH", path: "/api/ideas/:ideaId",
    body: z.object({ title: z.string().min(1).max(255), description: z.string().max(5000), estimatedCost: money, actualCost: money, verified: z.boolean(), isPublic: z.boolean() }).partial().passthrough(),
  }),
  t({ name: "archive_idea", description: "Archive an idea.", method: "POST", path: "/api/ideas/:ideaId/archive", destructive: true }),
  t({ name: "unarchive_idea", description: "Restore an archived idea.", method: "POST", path: "/api/ideas/:ideaId/unarchive" }),
  t({ name: "delete_idea", permanent: true, description: "Permanently delete an idea. Prefer archive_idea.", method: "DELETE", path: "/api/ideas/:ideaId", destructive: true }),
  t({ name: "set_idea_visibility", description: "Show or hide an idea publicly.", method: "PATCH", path: "/api/ideas/:ideaId/visibility", body: isPublicBody }),
  t({ name: "set_idea_score", description: "Set your own score for an idea (1 to 10).", method: "PUT", path: "/api/ideas/:ideaId/score", body: z.object({ score: z.number().int().min(1).max(10) }) }),
  t({ name: "clear_idea_score", description: "Remove your own score from an idea.", method: "DELETE", path: "/api/ideas/:ideaId/score", destructive: true }),
  t({ name: "set_idea_categories", description: "Replace the categories an idea belongs to.", method: "PUT", path: "/api/ideas/:ideaId/categories", body: z.object({ categoryIds: z.array(id) }) }),
  t({ name: "set_idea_rooms", description: "Replace the floorplan rooms an idea applies to.", method: "PUT", path: "/api/ideas/:ideaId/rooms", body: z.object({ roomIds: z.array(id) }) }),
  t({ name: "set_idea_visibility_override", description: "Set an idea's own visibility rules.", method: "PUT", path: "/api/ideas/:ideaId/visibility-override", body: doc(insertIdeaVisibilityOverrideSchema, { omit: ["ideaId"], partial: true }) }),
  t({ name: "clear_idea_visibility_override", description: "Remove an idea's own visibility rules.", method: "DELETE", path: "/api/ideas/:ideaId/visibility-override", destructive: true }),
  t({ name: "add_featured_item", description: "Feature a product on an idea.", method: "POST", path: "/api/ideas/:ideaId/featured-items", body: doc(insertFeaturedItemSchema, { omit: ["ideaId", "taskId"] }) }),
  t({ name: "update_featured_item", description: "Change a featured product.", method: "PATCH", path: "/api/featured-items/:featuredItemId", body: doc(insertFeaturedItemSchema, { omit: ["ideaId"], partial: true }) }),
  t({ name: "delete_featured_item", description: "Clear a featured product.", method: "DELETE", path: "/api/featured-items/:featuredItemId", destructive: true }),

  // ---- Vendors, categories, cost items
  t({ name: "create_vendor", description: "Add a vendor to a project.", method: "POST", path: "/api/vendors", body: doc(insertVendorSchema, { omit: ["userId"] }) }),
  t({ name: "update_vendor", description: "Change a vendor's details.", method: "PATCH", path: "/api/vendors/:vendorId", body: doc(insertVendorSchema, { omit: ["userId", "projectId"], partial: true }) }),
  t({ name: "delete_vendor", description: "Delete a vendor.", method: "DELETE", path: "/api/vendors/:vendorId", destructive: true }),
  t({ name: "create_category", description: "Add an idea category to a project.", method: "POST", path: "/api/projects/:projectId/categories", body: doc(insertCategorySchema, { omit: ["projectId"] }) }),
  t({ name: "update_category", description: "Rename or reorder a category.", method: "PATCH", path: "/api/categories/:categoryId", body: z.object({ name: z.string().min(1).max(100), sortOrder: z.number().int() }).partial() }),
  t({ name: "delete_category", description: "Delete a category.", method: "DELETE", path: "/api/categories/:categoryId", destructive: true }),
  t({ name: "create_cost_item", description: "Add a cost item to a phase.", method: "POST", path: "/api/cost-items", body: doc(insertCostItemSchema) }),
  t({ name: "update_cost_item", description: "Change a cost item.", method: "PATCH", path: "/api/cost-items/:costItemId", body: doc(insertCostItemSchema, { omit: ["phaseId"], partial: true }) }),
  t({ name: "delete_cost_item", description: "Delete a cost item.", method: "DELETE", path: "/api/cost-items/:costItemId", destructive: true }),

  // ---- Floorplan
  t({ name: "create_floorplan_room", description: "Draw a room on the floorplan.", method: "POST", path: "/api/floorplan-rooms", body: doc(insertFloorplanRoomSchema) }),
  t({ name: "update_floorplan_room", description: "Change a room's name, position, shape or colour.", method: "PATCH", path: "/api/floorplan-rooms/:roomId", body: doc(insertFloorplanRoomSchema, { omit: ["addressId", "projectId", "phaseId"], partial: true }) }),
  t({ name: "delete_floorplan_room", description: "Delete a room from the floorplan.", method: "DELETE", path: "/api/floorplan-rooms/:roomId", destructive: true }),
  t({ name: "delete_floorplan_asset", description: "Delete an uploaded floorplan image.", method: "DELETE", path: "/api/floorplan-assets/:assetId", destructive: true }),

  // ---- Decisions
  t({ name: "create_decision", description: "Start a decision with its slots.", method: "POST", path: "/api/projects/:projectId/decisions", body: createDecisionSchema }),
  t({ name: "update_decision", description: "Change a decision's details.", method: "PATCH", path: "/api/decisions/:decisionId", body: updateDecisionSchema }),
  t({ name: "delete_decision", description: "Delete a decision.", method: "DELETE", path: "/api/decisions/:decisionId", destructive: true }),
  t({ name: "add_decision_slot", description: "Add a slot (a thing being chosen) to a decision.", method: "POST", path: "/api/decisions/:decisionId/slots", body: slotSchema }),
  t({ name: "update_decision_slot", description: "Rename or reweight a decision slot.", method: "PATCH", path: "/api/decisions/:decisionId/slots/:slotId", body: slotSchema.partial() }),
  t({ name: "remove_decision_slot", description: "Clear a slot from a decision.", method: "DELETE", path: "/api/decisions/:decisionId/slots/:slotId", destructive: true }),
  t({ name: "set_slot_ideas", description: "Set the candidate ideas for a decision slot.", method: "PUT", path: "/api/decisions/:decisionId/slots/:slotId/ideas", body: setSlotIdeasSchema }),
  t({ name: "open_decision", description: "Open a decision for voting.", method: "POST", path: "/api/decisions/:decisionId/open" }),
  t({ name: "close_decision_round", description: "Close the current voting round now.", method: "POST", path: "/api/decisions/:decisionId/rounds/current/close" }),
  t({ name: "mark_ready_for_next_round", description: "Mark a decision ready for its next round.", method: "POST", path: "/api/decisions/:decisionId/ready" }),
  t({ name: "force_revote", description: "Start another voting round.", method: "POST", path: "/api/decisions/:decisionId/revote" }),
  t({ name: "restore_decision_candidate", description: "Bring back a candidate that was culled.", method: "POST", path: "/api/decisions/:decisionId/restore", body: z.object({}).passthrough() }),
  t({ name: "set_decision_winner", description: "Choose the winning idea for each slot.", method: "POST", path: "/api/decisions/:decisionId/winner", body: setWinnerSchema }),
  t({ name: "send_to_drawing_board", description: "Send a decision back to the drawing board.", method: "POST", path: "/api/decisions/:decisionId/drawing-board", body: z.object({ reason }).passthrough() }),
  t({ name: "reopen_decision", description: "Reopen a decided decision, with a reason.", method: "POST", path: "/api/decisions/:decisionId/reopen", body: reopenSchema }),
  t({ name: "promote_decision", description: "Turn a decision's winner into a task.", method: "POST", path: "/api/decisions/:decisionId/promote", body: promoteSchema }),
  t({ name: "detach_decision_promotion", description: "Detach a promoted decision from its task.", method: "DELETE", path: "/api/decisions/:decisionId/promotions/:promotionId/task", destructive: true }),
  t({ name: "detach_promotion", description: "Detach a promotion from its task.", method: "DELETE", path: "/api/promotions/:promotionId/task", destructive: true }),
  t({ name: "save_ballot", description: "Save your ballot (not final until submitted).", method: "PUT", path: "/api/decisions/:decisionId/ballot", body: saveBallotSchema }),
  t({ name: "submit_ballot", description: "Submit your ballot for a decision.", method: "POST", path: "/api/decisions/:decisionId/ballot/submit" }),
  t({ name: "start_room_use_decision", description: "Start a conversation about what a room is for.", method: "POST", path: "/api/projects/:projectId/rooms/:roomId/use-decision", body: roomUseSchema }),
  t({ name: "propose_room_use", description: "Propose a use for a room in a room-use decision.", method: "POST", path: "/api/decisions/:decisionId/proposals", body: z.object({ title: z.string().min(1).max(255) }) }),
  t({ name: "withdraw_room_use_proposal", description: "Withdraw a proposed room use.", method: "DELETE", path: "/api/decisions/:decisionId/proposals/:linkId", destructive: true }),

  // ======================= The rest of the app ===================================
  // ---- Your account
  t({ name: "get_me", description: "Your own profile.", method: "GET", path: "/api/auth/user" }),
  t({ name: "update_me", description: "Change your own profile.", method: "PATCH", path: "/api/auth/user", body: profileBody }),

  // ---- People and access (the routes only allow owners and managers)
  t({ name: "list_project_members", description: "People on a project and their roles.", method: "GET", path: "/api/projects/:projectId/members" }),
  t({ name: "set_project_member_role", description: "Change a project member's role.", method: "PATCH", path: "/api/projects/:projectId/members/:memberId/role", body: z.object({ role: memberRole }) }),
  t({ name: "remove_project_member", description: "Remove someone from a project.", method: "DELETE", path: "/api/projects/:projectId/members/:memberId", destructive: true }),
  t({ name: "list_project_invitations", description: "Pending invitations to a project.", method: "GET", path: "/api/projects/:projectId/invitations" }),
  t({ name: "invite_to_project", description: "Invite someone to a project; sends an email.", method: "POST", path: "/api/projects/:projectId/invitations", body: invitationBody }),
  t({ name: "cancel_project_invitation", description: "Cancel a pending project invitation.", method: "DELETE", path: "/api/projects/:projectId/invitations/:invitationId", destructive: true }),
  t({ name: "resend_project_invitation", description: "Send a project invitation email again.", method: "POST", path: "/api/projects/:projectId/invitations/:invitationId/resend" }),
  t({ name: "list_address_members", description: "People with access to an address.", method: "GET", path: "/api/addresses/:addressId/memberships" }),
  t({ name: "add_address_member", description: "Give an existing user access to an address.", method: "POST", path: "/api/addresses/:addressId/memberships", body: z.object({ userId: id, role: memberRole.optional() }) }),
  t({ name: "set_address_member_role", description: "Change someone's role on an address.", method: "PATCH", path: "/api/addresses/:addressId/memberships/:memberId/role", body: z.object({ role: memberRole }) }),
  t({ name: "remove_address_member", description: "Remove someone's access to an address.", method: "DELETE", path: "/api/addresses/:addressId/memberships/:memberId", destructive: true }),
  t({ name: "list_address_invitations", description: "Pending invitations to an address.", method: "GET", path: "/api/addresses/:addressId/invitations" }),
  t({ name: "invite_to_address", description: "Invite someone to an address; sends an email.", method: "POST", path: "/api/addresses/:addressId/invitations", body: invitationBody }),
  t({ name: "cancel_address_invitation", description: "Cancel a pending address invitation.", method: "DELETE", path: "/api/addresses/:addressId/invitations/:invitationId", destructive: true }),
  t({ name: "resend_address_invitation", description: "Send an address invitation email again.", method: "POST", path: "/api/addresses/:addressId/invitations/:invitationId/resend" }),
  t({ name: "accept_invitation", description: "Accept your invitation by token.", method: "POST", path: "/api/invitations/:token/accept" }),
  t({ name: "decline_invitation", description: "Decline your invitation by token.", method: "POST", path: "/api/invitations/:token/decline" }),

  // ---- Email templates (self-hosted workspaces)
  t({ name: "list_email_templates", description: "App's emails and custom wording.", method: "GET", path: "/api/email-templates", selfHostOnly: true }),
  t({ name: "preview_email_template", description: "Preview one email; nothing is sent.", method: "GET", path: "/api/email-templates/:key/preview", selfHostOnly: true }),
  t({ name: "set_email_template", description: "Customize the wording of one email.", method: "PUT", path: "/api/email-templates/:key", body: emailTemplateBody, selfHostOnly: true }),
  t({ name: "reset_email_template", description: "Put one email back to its default wording.", method: "DELETE", path: "/api/email-templates/:key", destructive: true, selfHostOnly: true }),

  // ---- Plan and usage
  t({ name: "get_plan_features", description: "Which plan features this workspace has.", method: "GET", path: "/api/entitlements/features" }),
  t({ name: "get_plan_usage", description: "Usage against plan limits.", method: "GET", path: "/api/entitlements/usage" }),
  t({ name: "list_plan_reconciliation_events", description: "Unacknowledged plan-downgrade changes.", method: "GET", path: "/api/entitlements/reconciliation-events" }),
  t({ name: "acknowledge_plan_reconciliation_event", description: "Dismiss a plan-change notice.", method: "POST", path: "/api/entitlements/reconciliation-events/:eventId/acknowledge" }),

  // ---- API tokens
  t({ name: "list_mcp_tokens", description: "Your MCP API tokens (never their secrets).", method: "GET", path: "/api/mcp-tokens" }),
  t({ name: "create_mcp_token", description: "Create an MCP token; the secret is shown once.", method: "POST", path: "/api/mcp-tokens", body: z.object({ name: z.string().min(1).max(100), role: z.enum(["read_only", "contributor"]).optional(), expiresInDays: z.number().int().min(1).max(365).nullable().optional() }) }),
  t({ name: "revoke_mcp_token", description: "Revoke an MCP API token.", method: "DELETE", path: "/api/mcp-tokens/:tokenId", destructive: true }),
  t({ name: "list_mcp_activity", description: "Recent changes made by MCP clients.", method: "GET", path: "/api/mcp-tokens/activity" }),

  // ---- Public showcase (the signed-out view)
  t({ name: "list_public_addresses", description: "Addresses with a public showcase.", method: "GET", path: "/api/public-addresses" }),
  t({ name: "list_public_projects", description: "Projects with a public showcase.", method: "GET", path: "/api/public-projects" }),
  t({ name: "get_public_branding", description: "Branding shown on public pages.", method: "GET", path: "/api/public/branding" }),
  t({ name: "get_public_showcase", description: "Project's public showcase.", method: "GET", path: "/api/showcase/:projectId" }),
  t({ name: "get_public_showcase_phases", description: "Phases shown publicly.", method: "GET", path: "/api/showcase/:projectId/phases" }),
  t({ name: "get_public_showcase_tasks", description: "Tasks shown publicly.", method: "GET", path: "/api/showcase/:projectId/tasks" }),
  t({ name: "get_public_showcase_ideas", description: "Ideas shown publicly.", method: "GET", path: "/api/showcase/:projectId/ideas" }),
  t({ name: "get_public_showcase_vendors", description: "Vendors shown publicly.", method: "GET", path: "/api/showcase/:projectId/vendors" }),
  t({ name: "get_public_showcase_cost_items", description: "Cost items shown publicly.", method: "GET", path: "/api/showcase/:projectId/cost-items" }),
  t({ name: "get_public_showcase_task_costs", description: "Task costs shown publicly.", method: "GET", path: "/api/showcase/:projectId/task-costs" }),
  t({ name: "get_public_showcase_featured_items", description: "Featured products shown publicly.", method: "GET", path: "/api/showcase/:projectId/featured-items" }),
  t({ name: "get_public_showcase_task_photos", description: "Task photos shown publicly.", method: "GET", path: "/api/showcase/:projectId/task-photos" }),
  t({ name: "get_public_showcase_floorplan_rooms", description: "Floorplan rooms shown publicly.", method: "GET", path: "/api/showcase/:projectId/floorplan-rooms" }),
  t({ name: "get_public_showcase_floorplan_background", description: "Floorplan image shown publicly.", method: "GET", path: "/api/showcase/:projectId/floorplan-background" }),
  t({ name: "get_public_showcase_visibility_settings", description: "What the public showcase shows and hides.", method: "GET", path: "/api/showcase/:projectId/visibility-settings" }),

  // ---- Fetching a web page
  t({ name: "scrape_url", description: "Read a web page's title, image and price.", method: "POST", path: "/api/scrape-url", body: z.object({ url: z.string().url() }) }),

  // ---- Files (sent as base64, up to 8 MB)
  t({ name: "upload_project_media", description: "Upload an image or video for a project.", method: "POST", path: "/api/projects/:projectId/media", upload: { field: "media" } }),
  t({ name: "upload_showcase_video", description: "Upload a showcase video (Plus and higher).", method: "POST", path: "/api/projects/:projectId/videos", upload: { field: "video" } }),
  t({ name: "cleanup_showcase_videos", description: "Delete showcase videos that are no longer used.", method: "POST", path: "/api/projects/:projectId/videos/cleanup", body: z.object({ urls: z.array(z.string()).max(100) }), destructive: true }),
  t({ name: "upload_floorplan", description: "Upload a floorplan image for an address.", method: "POST", path: "/api/upload/floorplan", upload: { field: "floorplan" }, body: z.object({ addressId: id, projectId: id.optional(), label: z.string().max(200).optional() }) }),
  t({ name: "upload_vendor_logo", description: "Set a vendor's logo.", method: "POST", path: "/api/vendors/:vendorId/logo", upload: { field: "logo" } }),
  t({ name: "add_task_photo", description: "Add a photo to a task, by file or by photoUrl.", method: "POST", path: "/api/tasks/:taskId/photos", upload: { field: "photo", optional: true }, body: z.object({ photoUrl: z.string().url().optional(), caption: z.string().max(500).optional(), photoType: z.string().max(20).optional(), order: z.number().int().optional() }).partial() }),
  t({ name: "set_task_featured_photo", description: "Set a task's featured photo.", method: "POST", path: "/api/tasks/:taskId/featured-photo", upload: { field: "photo" } }),

  // ---- Deleting a whole project or address for good
  t({ name: "delete_project", description: "Permanently delete a project and everything in it (owner only); archive_project is reversible.", method: "DELETE", path: "/api/projects/:projectId", destructive: true, requireConfirm: true }),
  t({ name: "delete_address", description: "Permanently delete an address and its projects (owner only); archive_address is reversible.", method: "DELETE", path: "/api/addresses/:addressId", destructive: true, requireConfirm: true }),
];

/**
 * Routes with no tool, and why. A route that is neither a tool nor here fails
 * tests/server/mcp-coverage.spec.ts.
 */
export const MCP_EXCLUDED: Array<{ match: RegExp; reason: string }> = [
  { match: /^(GET|HEAD) \/(\*|assets\/:p|llms\.txt|robots\.txt|sitemap\.xml|tour)$/, reason: "Web pages and static files, not data" },
  { match: /^GET \/api\/(status\/health|session\/status)$/, reason: "Server health and the browser's login probe; get_me covers who you are" },
  { match: /^POST \/api\/auth\/(sign-out|sign-up\/email|backup-login)$/, reason: "Signing in and out is for a browser session; a token has no session to start or end" },
  { match: /^[A-Z]+ \/api\/demo\//, reason: "The public demo's own controls" },
  { match: /^POST \/api\/help\/token$/, reason: "Mints a token for the in-app help panel, which only a browser can use" },
  { match: /^POST \/api\/navigation-reports$/, reason: "Browser telemetry" },
  { match: /^[A-Z]+ \/api\/public\/invitations\/:p/, reason: "The signed-out sign-up flow behind an invitation link, which creates accounts; accept_invitation covers someone who has one" },
  { match: /^[A-Z]+ \/mcp$/, reason: "The MCP endpoint itself" },
];

export function pathParams(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z]+)/g)].map((match) => match[1]);
}

type Json = Record<string, unknown>;

/** Keywords the route enforces anyway (it is the one validator), so the model does not need them spelled out. */
const SCHEMA_NOISE = ["$schema", "additionalProperties", "default", "format", "pattern", "minLength", "maxLength", "minimum", "maximum", "minItems", "maxItems", "examples"];

/**
 * Slims what zod-to-json-schema produces without changing what may be sent: drops the keywords above,
 * folds `anyOf: [X, null]` into `type: [X, "null"]`, removes zod's `not: {}` placeholders, and keeps
 * every property, `required` and `enum`. Bounds go too: the route reports them, and a description states the one that matters (a score is 1 to 10).
 */
export function slimSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(slimSchema);
  if (!node || typeof node !== "object") return node;
  const input = node as Json;
  const out: Json = {};
  for (const [key, value] of Object.entries(input)) {
    if (SCHEMA_NOISE.includes(key)) continue;
    if (key === "properties" && value && typeof value === "object") {
      out.properties = Object.fromEntries(Object.entries(value as Json).map(([name, child]) => [name, slimSchema(child)]));
    } else if (key === "enum" || key === "required") {
      out[key] = value;
    } else {
      out[key] = slimSchema(value);
    }
  }
  if (Array.isArray(out.anyOf)) {
    // Zod nests alternatives (`anyOf` inside `anyOf`) and marks "nothing allowed" as `not: {}`; flatten and drop those.
    const flat = (list: Json[]): Json[] => list.flatMap((member) => (Object.keys(member).length === 1 && Array.isArray(member.anyOf) ? flat(member.anyOf as Json[]) : [member]));
    const members = flat(out.anyOf as Json[]).filter((member) => !(Object.keys(member).length === 1 && "not" in member));
    // Text, number, flag, object and list all allowed (z.any or z.unknown): no constraint to describe.
    const kinds = new Set(members.flatMap((member) => (Array.isArray(member.type) ? member.type : [member.type])));
    if (["string", "object", "array"].every((kind) => kinds.has(kind))) return typeof out.description === "string" ? { description: out.description } : {};
    const nullable = members.some((member) => member.type === "null" && Object.keys(member).length === 1);
    const rest = members.filter((member) => !(member.type === "null" && Object.keys(member).length === 1));
    if (rest.length === 1 && !("type" in out)) {
      const { anyOf: _drop, ...others } = out;
      const only = rest[0];
      const merged: Json = { ...only, ...others };
      if (nullable) merged.type = typeof only.type === "string" ? [only.type, "null"] : Array.isArray(only.type) ? Array.from(new Set([...(only.type as string[]), "null"])) : merged.type;
      return nullable && !merged.type ? { anyOf: [only, { type: "null" }] } : merged;
    }
    // One alternative is "anything": the field takes any value.
    if (members.some((member) => Object.keys(member).length === 0)) return typeof out.description === "string" ? { description: out.description } : {};
    out.anyOf = members;
  }
  if (out.properties && Object.keys(out.properties as Json).length === 0) delete out.properties;
  return out;
}

/** Optional fields of a body that are a bare string, number or flag, folded into one line by `foldPlainFields`. */
const PLAIN_TYPES: Record<string, string> = { string: "text", boolean: "flag", integer: "int", number: "number" };

/**
 * A body with many ordinary fields spends most of its tokens on `"name":{"type":"string"}` over and
 * over. The optional fields that are just text, a number or a flag are named in one description
 * instead, grouped by type; they are still accepted, and the route still validates them.
 */
function foldPlainFields(body: unknown): unknown {
  if (!body || typeof body !== "object") return body;
  const schema = body as { type?: unknown; properties?: Record<string, Json>; required?: string[]; description?: string };
  if (schema.type !== "object" || !schema.properties || Object.keys(schema.properties).length < 4) return body;
  const groups: Record<string, string[]> = {};
  const kept: Record<string, Json> = {};
  for (const [name, field] of Object.entries(schema.properties)) {
    const types = (Array.isArray(field.type) ? field.type : [field.type]).filter((type) => type !== "null");
    const plain = types.length === 1 && typeof types[0] === "string" && PLAIN_TYPES[types[0]] && Object.keys(field).every((key) => key === "type" || key === "description") && !schema.required?.includes(name);
    // A field's own hint ("Amount like 1250") names its group, so it is said once rather than per field.
    if (plain) (groups[typeof field.description === "string" ? field.description : PLAIN_TYPES[types[0] as string]] ??= []).push(name);
    else kept[name] = field;
  }
  const folded = Object.values(groups).reduce((total, names) => total + names.length, 0);
  if (folded < 3) return body;
  const also = Object.entries(groups).map(([type, names]) => `${type}: ${names.join(", ")}`).join("; ");
  return { ...schema, properties: kept, description: `Optional, ${also}${schema.description ? `. ${schema.description}` : ""}` };
}

/**
 * What a list tool accepts beyond its ids: its pages, and the brief or full view. The help chat is
 * told only about `offset` (a page of 25 is fixed for it, each result gives the next `nextOffset`, and
 * one item in full is a get_* call), which saves it tokens; the server still honours the others.
 */
const LIST_ARGUMENTS = {
  detail: { enum: ["brief", "full"] },
  limit: { type: "integer" },
  offset: { type: "integer" },
};
const COMPACT_LIST_ARGUMENTS = { offset: LIST_ARGUMENTS.offset };

export interface InputSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: false;
}

/**
 * JSON Schema for a tool's arguments: the path's ids, and a `body` when it takes one. The compact form
 * is what the help chat is sent, because it pays for every definition on every turn; other clients get
 * the complete form, unchanged apart from the list arguments (`detail`, `limit`, `offset`) they may use.
 */
export function inputSchemaFor(spec: McpToolSpec, options: { compact?: boolean } = {}): InputSchema {
  const compact = Boolean(options.compact);
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const name of pathParams(spec.path)) {
    properties[name] = compact
      ? { type: "string" }
      : { type: "string", minLength: 1, maxLength: 64, description: ID_NOTES[name] ?? `The ${name.replace(/Id$/, "")} id` };
    required.push(name);
  }
  if (spec.upload) {
    properties.file = compact
      ? { type: "object", description: `{filename, contentType, dataBase64}, up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB` }
      : {
          type: "object",
          description: `The file, base64-encoded, up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`,
          properties: { filename: { type: "string" }, contentType: { type: "string", description: "e.g. image/jpeg" }, dataBase64: { type: "string" } },
          required: ["filename", "contentType", "dataBase64"],
        };
    if (!spec.upload.optional) required.push("file");
  }
  if (spec.requireConfirm) {
    properties.confirm = {
      type: "boolean",
      description: compact ? "true only after the person confirms" : "Must be true. Only send it after the person has said, in this conversation, that they want this permanent deletion.",
    };
    required.push("confirm");
  }
  if (spec.body) {
    const { $schema: _ignored, ...schema } = zodToJsonSchema(spec.body, { target: "jsonSchema7", $refStrategy: "none" }) as Record<string, unknown>;
    properties.body = compact ? foldPlainFields(slimSchema(schema)) : schema;
    if (spec.method !== "PATCH" && spec.method !== "PUT" && !spec.upload && !(spec.body instanceof z.ZodObject && Object.values((spec.body as z.ZodObject<any>).shape).every((field: any) => field.isOptional()))) required.push("body");
  }
  if (isListTool(spec)) Object.assign(properties, compact ? COMPACT_LIST_ARGUMENTS : LIST_ARGUMENTS);
  if (compact) return { type: "object", properties, ...(required.length ? { required } : {}) };
  return { type: "object", properties, required, additionalProperties: false };
}
