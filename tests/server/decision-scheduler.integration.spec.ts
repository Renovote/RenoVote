import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let rounds: typeof import("../../server/services/decision-rounds");
let scheduler: typeof import("../../server/services/decision-scheduler");
let store: typeof import("../../server/decision-storage").decisionStorage;

const A = "demo-user";
const B = "demo-collaborator";
const HOUR = 60 * 60 * 1000;
const T0 = new Date("2030-06-10T12:00:00.000Z");
const at = (hoursFromT0: number) => new Date(T0.getTime() + hoursFromT0 * HOUR);

beforeAll(async () => {
  h = await startServerHarness("decision-scheduler");
  rounds = await import("../../server/services/decision-rounds");
  scheduler = await import("../../server/services/decision-scheduler");
  ({ decisionStorage: store } = await import("../../server/decision-storage"));
  await h.signInAsDemo();
});

beforeEach(async () => {
  // A sweep looks at every open round, so each test starts with none left over from the last.
  const { decisions } = await import("../../server/database/schema");
  await h.db.delete(decisions);
});

afterAll(async () => {
  await h?.close();
});

let counter = 0;

/** An open decision whose round-1 deadline is `deadlineHours` after T0. */
async function openWithDeadline(deadlineHours: number | null, settings: Record<string, unknown> = {}) {
  const created = await h.request<any>("POST", `/api/projects/${h.project.id}/decisions`, {
    title: `Timed ${++counter}`,
    settings: { seedFromScores: false, ...settings },
    dueAt: deadlineHours === null ? null : at(deadlineHours).toISOString(),
    slots: [{ name: "Choice" }],
  });
  const ideas = await Promise.all(["X", "Y", "Z"].map((t) => h.storage.createIdea({ projectId: h.project.id, title: `${t}${++counter}`, createdById: A })));
  const put = await h.request<any>("PUT", `/api/decisions/${created.json.id}/slots/${created.json.slots[0].id}/ideas`, { ideaIds: ideas.map((i) => i.id) });
  const links = put.json.decision.slots[0].candidates.map((c: any) => c.id);
  // Open "in the past" relative to T0 so the deadline sits in the future for the open call.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at(-1000));
  try {
    // Straight to the service: the session cookie really does expire before the fake date.
    const opened = await rounds.openDecision(created.json.id, A);
    expect(opened.status).toBe("voting");
  } finally {
    vi.useRealTimers();
  }
  return { id: created.json.id as string, links: links as string[] };
}

const spy = () => {
  const sent: Array<{ to: string; kind: string }> = [];
  return { sent, send: async (payload: { to: string; kind: string }) => (sent.push({ to: payload.to, kind: payload.kind }), "sent" as const) };
};

describe("deadlines", () => {
  it("gives the first round the decision's deadline, and moving the deadline moves the round", async () => {
    const d = await openWithDeadline(48);
    const round = (await store.getRounds(d.id))[0];
    expect(new Date(round.closesAt as never).toISOString()).toBe(at(48).toISOString());

    await h.request("PATCH", `/api/decisions/${d.id}`, { dueAt: at(72).toISOString() });
    expect(new Date((await store.getRounds(d.id))[0].closesAt as never).toISOString()).toBe(at(72).toISOString());
    await h.request("PATCH", `/api/decisions/${d.id}`, { dueAt: null });
    expect((await store.getRounds(d.id))[0].closesAt).toBeNull();
  });

  it("closes a round whose deadline has passed and carries on with what was voted", async () => {
    const d = await openWithDeadline(10);
    await rounds.saveBallot(d.id, A, { values: [{ slotIdeaId: d.links[0], value: 9 }, { slotIdeaId: d.links[1], value: 8 }, { slotIdeaId: d.links[2], value: 2 }] });
    await rounds.submitBallot(d.id, A);

    const early = await scheduler.sweepDecisions({ now: at(9), sendEmail: spy().send });
    expect(early.closed).toBe(0);
    expect((await store.getRounds(d.id))[0].status).toBe("open");

    const result = await scheduler.sweepDecisions({ now: at(11), sendEmail: spy().send });
    expect(result.closed).toBeGreaterThanOrEqual(1);
    const round = (await store.getRounds(d.id))[0];
    expect(round).toMatchObject({ status: "closed", closeReason: "deadline", closedByUserId: null });
    // B never voted, but the decision moved on instead of stalling.
    expect((await h.request<any>("GET", `/api/decisions/${d.id}`)).json.currentRound).toBe(2);
  });

  it("leaves an overdue round open when the requester chose to only flag it", async () => {
    const d = await openWithDeadline(10, { deadlineMode: "flag_only" });
    const result = await scheduler.sweepDecisions({ now: at(500), sendEmail: spy().send });
    expect(result.closed).toBe(0);
    expect((await store.getRounds(d.id))[0].status).toBe("open");
    const detail = await h.request<any>("GET", `/api/decisions/${d.id}/results`);
    expect(detail.json.rounds[0]).toMatchObject({ status: "open", closesAt: at(10).toISOString() });
  });

  it("ignores rounds with no deadline and is safe to run repeatedly", async () => {
    const d = await openWithDeadline(null);
    const first = await scheduler.sweepDecisions({ now: at(9999), sendEmail: spy().send });
    const second = await scheduler.sweepDecisions({ now: at(9999), sendEmail: spy().send });
    expect(first.closed + second.closed).toBe(first.closed);
    expect((await store.getRounds(d.id))[0].status).toBe("open");
  });

  it("two sweeps at once close a round exactly once", async () => {
    const d = await openWithDeadline(5);
    await Promise.all([
      scheduler.sweepDecisions({ now: at(6), sendEmail: spy().send }),
      scheduler.sweepDecisions({ now: at(6), sendEmail: spy().send }),
    ]);
    expect((await store.getRounds(d.id)).filter((r) => r.number === 1)).toHaveLength(1);
    expect((await store.getRounds(d.id))[0].status).toBe("closed");
  });
});

describe("reminders", () => {
  it("reminds only people who have not submitted, once per window", async () => {
    const d = await openWithDeadline(30);
    await rounds.saveBallot(d.id, A, { values: [] });
    await rounds.submitBallot(d.id, A);
    const mail = spy();

    expect((await scheduler.sweepDecisions({ now: at(0), sendEmail: mail.send })).reminded).toBe(0);

    // 24 hours out: B has not voted, A has.
    expect((await scheduler.sweepDecisions({ now: at(7), sendEmail: mail.send })).reminded).toBe(1);
    expect(mail.sent).toEqual([{ to: "collaborator@example.com", kind: "reminder" }]);
    expect((await scheduler.sweepDecisions({ now: at(8), sendEmail: mail.send })).reminded).toBe(0);

    // 2 hours out is a fresh window.
    expect((await scheduler.sweepDecisions({ now: at(28.5), sendEmail: mail.send })).reminded).toBe(1);
    expect(mail.sent).toHaveLength(2);
    expect((await scheduler.sweepDecisions({ now: at(29), sendEmail: mail.send })).reminded).toBe(0);
  });

  it("stops reminding someone once they submit", async () => {
    const d = await openWithDeadline(30);
    const mail = spy();
    await scheduler.sweepDecisions({ now: at(7), sendEmail: mail.send });
    expect(mail.sent.map((m) => m.to).sort()).toEqual(["collaborator@example.com", "demo@example.com"]);

    // A submits before the 2-hour window; B does not.
    await rounds.submitBallot(d.id, A);
    await scheduler.sweepDecisions({ now: at(28.5), sendEmail: mail.send });
    expect(mail.sent).toHaveLength(3);
    expect(mail.sent[2]).toEqual({ to: "collaborator@example.com", kind: "reminder" });
  });

  it("starts the next round's reminders fresh when a round closes early and a new deadline applies", async () => {
    const d = await openWithDeadline(30);
    await rounds.submitBallot(d.id, A);
    await rounds.submitBallot(d.id, B);
    const next = (await store.getRounds(d.id)).find((r) => r.number === 2);
    expect(next).toMatchObject({ status: "open" });
    const mail = spy();
    await scheduler.sweepDecisions({ now: at(28.5), sendEmail: mail.send });
    expect(mail.sent.map((m) => m.to).sort()).toEqual(["collaborator@example.com", "demo@example.com"]);
  });

  it("retries a reminder that failed to send on the next sweep", async () => {
    const d = await openWithDeadline(30);
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls <= 2) throw new Error("mail down");
      return "sent" as const;
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await scheduler.sweepDecisions({ now: at(7), sendEmail: flaky })).reminded).toBe(0);
      const retry = await scheduler.sweepDecisions({ now: at(8), sendEmail: flaky });
      expect(retry.reminded).toBeGreaterThanOrEqual(1);
    } finally {
      quiet.mockRestore();
    }
    expect(d.id).toBeTruthy();
  });

  it("tells the other voters when a vote opens, but not the person who opened it", async () => {
    const d = await openWithDeadline(48);
    const mail = spy();
    const sent = await scheduler.notifyDecisionOpened(d.id, A, mail.send);
    expect(sent).toBe(1);
    expect(mail.sent).toEqual([{ to: "collaborator@example.com", kind: "opened" }]);
  });
});
