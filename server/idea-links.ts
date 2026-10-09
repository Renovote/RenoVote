import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { IdeaLinks } from "../contracts/decisions";
import { db } from "./db";
import { decisionSlotIdeas, decisionSlots, decisions, ideas, promotions, tasks } from "@database/schema";

/**
 * An idea is an independent record. What used to be its `status` and `taskId`
 * columns is derived here from the decisions it was part of and the promotions
 * that attached it to tasks.
 *
 * - promoted to a task, or won a decided decision: approved, then in_progress or
 *   completed following its task
 * - lost a decided decision and never won one: rejected
 * - otherwise: pending
 */
export function deriveIdeaLinks(input: {
  promotedTasks: Array<{ taskId: string | null; taskStatus: string | null }>;
  won: boolean;
  lost: boolean;
}): IdeaLinks {
  const tasksPromoted = input.promotedTasks.filter((entry) => entry.taskId);
  const taskIds = [...new Set(tasksPromoted.map((entry) => entry.taskId!))];
  const taskStatuses = tasksPromoted.map((entry) => String(entry.taskStatus ?? "").replace(/-/g, "_"));
  let status = "pending";
  if (input.promotedTasks.length > 0 || input.won) {
    status = taskStatuses.includes("completed") ? "completed" : taskStatuses.includes("in_progress") ? "in_progress" : "approved";
  } else if (input.lost) {
    status = "rejected";
  }
  return { status, taskId: taskIds[0] ?? null, taskIds };
}

/** Derived links for every idea in one project, in two queries. */
export async function ideaLinksForProject(projectId: string): Promise<Map<string, IdeaLinks>> {
  const promoted = await db
    .select({ ideaId: promotions.ideaId, taskId: promotions.taskId, taskStatus: tasks.status })
    .from(promotions)
    .innerJoin(ideas, eq(ideas.id, promotions.ideaId))
    .leftJoin(tasks, eq(tasks.id, promotions.taskId))
    .where(and(eq(ideas.projectId, projectId), isNotNull(promotions.ideaId)))
    .orderBy(asc(promotions.createdAt));

  const linkRows = await db
    .select({ ideaId: decisionSlotIdeas.ideaId, state: decisionSlotIdeas.state })
    .from(decisionSlotIdeas)
    .innerJoin(decisionSlots, eq(decisionSlots.id, decisionSlotIdeas.slotId))
    .innerJoin(decisions, eq(decisions.id, decisionSlots.decisionId))
    .where(and(eq(decisions.projectId, projectId), eq(decisions.status, "decided")));

  const byIdea = new Map<string, { promotedTasks: Array<{ taskId: string | null; taskStatus: string | null }>; won: boolean; lost: boolean }>();
  const entry = (ideaId: string) => {
    const existing = byIdea.get(ideaId) ?? { promotedTasks: [], won: false, lost: false };
    byIdea.set(ideaId, existing);
    return existing;
  };
  for (const row of promoted) if (row.ideaId) entry(row.ideaId).promotedTasks.push({ taskId: row.taskId, taskStatus: row.taskStatus });
  for (const row of linkRows) {
    if (row.state === "won") entry(row.ideaId).won = true;
    if (row.state === "declined") entry(row.ideaId).lost = true;
  }
  return new Map([...byIdea].map(([ideaId, value]) => [ideaId, deriveIdeaLinks(value)]));
}

const NONE: IdeaLinks = { status: "pending", taskId: null, taskIds: [] };

/** Adds `status`, `taskId` and `taskIds` to ideas, which may come from several projects. */
export async function withIdeaLinks<T extends { id: string; projectId: string }>(rows: T[]): Promise<Array<T & IdeaLinks>> {
  const projectIds = [...new Set(rows.map((row) => row.projectId))];
  const maps = new Map<string, Map<string, IdeaLinks>>();
  for (const projectId of projectIds) maps.set(projectId, await ideaLinksForProject(projectId));
  return rows.map((row) => ({ ...row, ...(maps.get(row.projectId)?.get(row.id) ?? NONE), taskIds: [...((maps.get(row.projectId)?.get(row.id) ?? NONE).taskIds ?? [])] }));
}
