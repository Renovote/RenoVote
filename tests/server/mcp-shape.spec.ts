import { describe, expect, it } from "vitest";
import { cleanDeep, MCP_NOTICE, shapeResult } from "../../server/mcp/shape";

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
});
