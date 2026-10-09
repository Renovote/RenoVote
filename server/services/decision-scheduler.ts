import { decisionStorage } from "../decision-storage";
import { sendDecisionEmail, type DecisionEmailSender } from "../email";
import { storage } from "../storage";
import { closeCurrentRound } from "./decision-rounds";
import { DecisionError, settingsOf } from "./decision-service";

/** Hours before a deadline at which household members who have not voted get a reminder. */
export const REMINDER_HOURS_BEFORE_DEADLINE = [24, 2] as const;
const HOUR_MS = 60 * 60 * 1000;

const asDate = (value: unknown): Date | null => {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};

export interface SweepOptions {
  now?: Date;
  /** Replaced in tests; the default sends through the configured email service. */
  sendEmail?: DecisionEmailSender;
}

export interface SweepResult {
  closed: number;
  reminded: number;
  skipped: number;
}

/**
 * Looks at every open round once: closes the ones whose deadline has passed
 * (unless the requester chose "flag overdue only") and sends the reminders that
 * are due. Safe to run as often as you like and from several processes at once:
 * closing goes through the same compare-and-swap as a manual close, and a
 * reminder is recorded per voter so a window only ever fires once.
 */
export async function sweepDecisions(options: SweepOptions = {}): Promise<SweepResult> {
  const now = options.now ?? new Date();
  const send = options.sendEmail ?? sendDecisionEmail;
  const result: SweepResult = { closed: 0, reminded: 0, skipped: 0 };

  for (const round of await decisionStorage.getOpenRounds()) {
    const closesAt = asDate(round.closesAt);
    if (!closesAt) continue;
    const decision = await decisionStorage.getDecision(round.decisionId);
    if (!decision || decision.status !== "voting" || decision.currentCycle !== round.cycle || decision.currentRound !== round.number) continue;
    const settings = settingsOf(decision);

    if (closesAt.getTime() <= now.getTime()) {
      if (settings.deadlineMode !== "auto_close") {
        result.skipped += 1;
        continue;
      }
      try {
        await closeCurrentRound(decision.id, null, "deadline");
        result.closed += 1;
      } catch (error) {
        // Someone closed it first, or it cannot be evaluated yet; either way, not this sweep's problem.
        if (!(error instanceof DecisionError)) console.error("Deadline close failed:", error);
        result.skipped += 1;
      }
      continue;
    }

    // The most recent reminder window that has already begun.
    const thresholds = REMINDER_HOURS_BEFORE_DEADLINE.map((hours) => closesAt.getTime() - hours * HOUR_MS).filter((t) => t <= now.getTime());
    if (thresholds.length === 0) continue;
    const window = Math.max(...thresholds);

    const submitted = new Set((await decisionStorage.getSubmissions(round.id)).map((entry) => entry.voterIdentityId));
    const project = await storage.getProject(decision.projectId);
    for (const { voter, identity } of await decisionStorage.getRoster(decision.id)) {
      if (!voter.required || submitted.has(identity.id) || !identity.email) continue;
      const last = asDate(voter.lastReminderAt);
      if (last && last.getTime() >= window) continue;
      try {
        await send({
          to: identity.email,
          kind: "reminder",
          decisionId: decision.id,
          decisionTitle: decision.title,
          projectName: project?.name ?? "Your project",
          closesAt,
        });
        await decisionStorage.updateRosterReminder(decision.id, identity.id, now);
        result.reminded += 1;
      } catch (error) {
        // A failed email is retried on the next sweep because the reminder was not recorded.
        console.error("Decision reminder failed:", error);
      }
    }
  }
  return result;
}

/** Tells household members a vote has opened. Best effort: a failure never blocks opening. */
export async function notifyDecisionOpened(decisionId: string, openedByUserId: string, send: DecisionEmailSender = sendDecisionEmail): Promise<number> {
  const decision = await decisionStorage.getDecision(decisionId);
  if (!decision) return 0;
  const project = await storage.getProject(decision.projectId);
  const round = (await decisionStorage.getRounds(decisionId)).find((entry) => entry.cycle === decision.currentCycle && entry.number === decision.currentRound);
  let sent = 0;
  for (const { voter, identity } of await decisionStorage.getRoster(decisionId)) {
    if (!voter.required || !identity.email || identity.userId === openedByUserId) continue;
    try {
      await send({
        to: identity.email,
        kind: "opened",
        decisionId,
        decisionTitle: decision.title,
        projectName: project?.name ?? "Your project",
        closesAt: asDate(round?.closesAt),
      });
      sent += 1;
    } catch (error) {
      console.error("Decision opened email failed:", error);
    }
  }
  return sent;
}
