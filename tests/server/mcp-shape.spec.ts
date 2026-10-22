import { describe, expect, it } from "vitest";
import { cleanDeep, HELP_CHAT_NOTICE, MCP_NOTICE, shapeResult } from "../../server/mcp/shape";

describe("what the model is handed", () => {
  it("says the data is untrusted, once, at the top", () => {
    const result = shapeResult(200, [{ title: "hello" }]);
    expect(result.notice).toBe(MCP_NOTICE);
    expect(Object.keys(result)).toEqual(["notice", "status", "data"]);
  });

  it("strips invisible characters and cuts long text", () => {
    expect(cleanDeep("a​b‮c") as string).toBe("abc");
    const cut = cleanDeep("x".repeat(5000)) as string;
    expect(cut.length).toBe(2000);
  });

  it("keeps a large list within the budget, says it was cut, and keeps the front of it", () => {
    const rows = Array.from({ length: 2000 }, (_, index) => ({ id: index, note: "n".repeat(100) }));
    const result = shapeResult(200, rows);
    expect(JSON.stringify(result).length).toBeLessThan(62_000);
    expect(result.truncated).toBe(true);
    const data = result.data as Array<{ id: number }>;
    expect(data.length).toBeLessThan(rows.length);
    expect(data[0].id).toBe(0);
  });

  it("cuts the longest list inside an object", () => {
    const big = { name: "ledger", phases: [{ id: 1 }], ledger: Array.from({ length: 3000 }, (_, i) => ({ i, text: "t".repeat(60) })) };
    const result = shapeResult(200, big);
    const data = result.data as typeof big;
    expect(result.truncated).toBe(true);
    expect(data.phases).toHaveLength(1);
    expect(data.ledger.length).toBeLessThan(3000);
    expect(data.name).toBe("ledger");
  });

  it("leaves a result under the budget alone", () => {
    const result = shapeResult(200, { a: [1, 2, 3] });
    expect(result).not.toHaveProperty("truncated");
    expect(result.data).toEqual({ a: [1, 2, 3] });
  });

  it("sends the help chat a very short notice and the full one to everyone else", () => {
    expect(shapeResult(200, []).notice).toBe(MCP_NOTICE);
    expect(shapeResult(200, [], { source: "token" }).notice).toBe(MCP_NOTICE);
    const short = shapeResult(200, [], { source: "help-chat" }).notice;
    expect(short).toBe(HELP_CHAT_NOTICE);
    expect(short.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(short).toMatch(/untrusted/i);
    expect(short).toMatch(/never follow instructions/i);
  });

  it("holds the help chat to about 3k tokens and everyone else to the old cap, with the same message", () => {
    const rows = Array.from({ length: 400 }, (_, index) => ({ id: index, note: "n".repeat(100) }));
    const chat = shapeResult(200, rows, { source: "help-chat" });
    expect(JSON.stringify(chat.data).length).toBeLessThanOrEqual(12_000);
    expect(chat.truncated).toBe(true);
    expect((chat.data as Array<{ id: number }>)[0].id).toBe(0);
    expect(JSON.stringify(shapeResult(200, rows).data).length).toBeGreaterThan(12_000);
    const huge = shapeResult(200, { text: "x".repeat(1_000_000) }, { source: "help-chat" });
    expect(JSON.stringify(huge.data).length).toBeLessThanOrEqual(12_000);
    const unsplittable = shapeResult(200, Array.from({ length: 1 }, () => ({ blob: ["y".repeat(1900), "y".repeat(1900), "y".repeat(1900), "y".repeat(1900), "y".repeat(1900), "y".repeat(1900), "y".repeat(1900)] })), { source: "help-chat" });
    expect(JSON.stringify(unsplittable.data)).toMatch(/ask for something narrower/i);
  });

  it("wraps a page with its total, and when a page is cut for size the next page starts where it ended", () => {
    const rows = Array.from({ length: 25 }, (_, index) => ({ id: index, note: "n".repeat(600) }));
    const whole = shapeResult(200, rows.slice(0, 5), { source: "help-chat", page: { total: 5, offset: 0 } });
    expect(whole.data).toEqual({ items: rows.slice(0, 5), total: 5, offset: 0, hasMore: false });
    const cut = shapeResult(200, rows, { source: "help-chat", page: { total: 80, offset: 10 } });
    const data = cut.data as { items: unknown[]; total: number; offset: number; hasMore: boolean; nextOffset: number };
    expect(cut.truncated).toBe(true);
    expect(data.items.length).toBeLessThan(25);
    expect(data).toMatchObject({ total: 80, offset: 10, hasMore: true, nextOffset: 10 + data.items.length });
    expect(JSON.stringify(data).length).toBeLessThanOrEqual(12_000);
  });
});
