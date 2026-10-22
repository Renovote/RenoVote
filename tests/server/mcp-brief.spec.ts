import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { briefPage, briefRow, readListView } from "../../server/mcp/brief";
import { slimSchema, inputSchemaFor, MCP_TOOLS } from "../../server/mcp/tools";
import { startServerHarness } from "./helpers/server-harness";

process.env.MCP_REQUESTS_PER_MINUTE = "100000";

const tokens = (value: unknown) => Math.ceil(JSON.stringify(value).length / 4);
const spec = (name: string) => MCP_TOOLS.find((tool) => tool.name === name)!;

describe("a brief row", () => {
  it("keeps what identifies and describes the item, and drops the bulk", () => {
    const row = briefRow({
      id: "i1", projectId: "p1", title: "Tile", description: "x".repeat(400), imageUrls: ["https://a/1.jpg"], createdAt: "2026-01-01", updatedAt: "2026-01-02",
      archivedAt: null, estimatedCost: "100.00", verified: 1, isArchived: 0, isPublic: 1, plannedDate: "2026-07-22T00:53:23.911Z", categoryIds: ["c1", "c2"], rooms: [{ id: "r1", name: "Kitchen", polygon: [1, 2, 3] }], createdById: "u1", notes: "",
    }) as Record<string, any>;
    expect(row).toEqual({ id: "i1", projectId: "p1", title: "Tile", description: `${"x".repeat(139)}…`, estimatedCost: "100.00", verified: 1, isPublic: 1, plannedDate: "2026-07-22", categoryIds: ["c1", "c2"] });
  });

  it("keeps only the listed fields when a tool names them, in that order, and still cuts long text", () => {
    expect(briefRow({ id: "a", name: "n".repeat(300), secret: "s", extra: 1 }, ["name", "id"])).toEqual({ name: `${"n".repeat(139)}…`, id: "a" });
  });

  it("never drops the ids a write tool takes as input, for the tools that name their fields", () => {
    const ids = (name: string) => spec(name).brief!.keep.filter((key) => /Ids?$|^id$/.test(key));
    expect(ids("list_projects")).toEqual(expect.arrayContaining(["id", "addressId"]));
    expect(ids("list_tasks")).toEqual(expect.arrayContaining(["id", "phaseId"]));
    expect(ids("list_ideas")).toEqual(expect.arrayContaining(["id", "taskIds", "categoryIds", "roomIds"]));
    expect(ids("list_decisions")).toEqual(expect.arrayContaining(["id", "roomId"]));
    expect(ids("list_purchases")).toEqual(expect.arrayContaining(["id", "ideaId", "taskId"]));
  });
});

describe("pages", () => {
  const rows = Array.from({ length: 60 }, (_, index) => ({ id: `r${index}`, name: `Row ${index}` }));

  it("defaults to brief for the help chat and full for a token, and clamps what it is given", () => {
    expect(readListView({}, "help-chat")).toEqual({ detail: "brief", limit: 25, offset: 0 });
    expect(readListView({}, "token").detail).toBe("full");
    expect(readListView({ detail: "brief" }, "token").detail).toBe("brief");
    expect(readListView({ detail: "full" }, "help-chat").detail).toBe("full");
    expect(readListView({ detail: "everything" }, "help-chat").detail).toBe("brief");
    expect(readListView({ limit: 9999, offset: -4 }, "token")).toMatchObject({ limit: 100, offset: 0 });
    expect(readListView({ limit: "ten", offset: 1.5 }, "token")).toMatchObject({ limit: 25, offset: 0 });
  });

  it("takes the requested slice and reports the whole length", () => {
    const page = briefPage(spec("list_vendors"), rows, { detail: "brief", limit: 10, offset: 55 });
    expect(page.rows).toHaveLength(5);
    expect(page).toMatchObject({ total: 60, offset: 55 });
  });
});

describe("slimming a schema", () => {
  it("drops the noise and folds nullable fields, and keeps properties, required and enums", () => {
    const slim = slimSchema({
      $schema: "x", type: "object", additionalProperties: false, required: ["a"],
      properties: {
        a: { type: "string", minLength: 1, maxLength: 5, format: "uri" },
        b: { anyOf: [{ type: "string", maxLength: 9 }, { type: "null" }] },
        c: { type: "string", enum: ["x", "y"], default: "x" },
        d: { anyOf: [{ not: {} }, { type: "string", format: "date-time" }] },
        default: { type: "boolean" },
      },
    });
    expect(slim).toEqual({
      type: "object", required: ["a"],
      properties: { a: { type: "string" }, b: { type: ["string", "null"] }, c: { type: "string", enum: ["x", "y"] }, d: { type: "string" }, default: { type: "boolean" } },
    });
  });

  it("leaves the complete schema alone for every client but the help chat", () => {
    const full = inputSchemaFor(spec("update_featured_item"));
    expect(full.additionalProperties).toBe(false);
    expect(Object.keys((full.properties.body as any).properties)).toContain("receiptUrl");
    const compact = inputSchemaFor(spec("update_featured_item"), { compact: true });
    expect(JSON.stringify(compact)).toContain("receiptUrl");
    expect(compact.additionalProperties).toBeUndefined();
  });

  it("adds only optional arguments to a list tool, and nothing to any other", () => {
    const list = inputSchemaFor(spec("list_tasks"));
    expect(Object.keys(list.properties).sort()).toEqual(["detail", "limit", "offset", "projectId"]);
    expect(list.required).toEqual(["projectId"]);
    expect(Object.keys(inputSchemaFor(spec("get_task")).properties)).toEqual(["taskId"]);
  });
});

// ---- On the demo seed, through POST /mcp ------------------------------------------------------------

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
let secret = "";

beforeAll(async () => {
  h = await startServerHarness("mcp-brief");
  await h.signInAsDemo();
  app = (await import("../../server/http/app")).createApp();
  secret = (await h.request<{ secret: string }>("POST", "/api/mcp-tokens", { name: "brief", role: "contributor" })).json!.secret;
}, 60_000);

afterAll(async () => {
  await h?.close();
});

async function run(name: string, args: Record<string, unknown>) {
  const response = await app.request("http://127.0.0.1:4000/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${secret}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const text = ((await response.json()) as any).result.content[0].text as string;
  return { text, body: JSON.parse(text) };
}

/**
 * The budget for a brief list: tokens in one row, on the demo seed. The default page is 25 rows and the
 * help chat's cap is 12,000 characters (3,000 tokens), so a row must stay under 3,000 / 25 = 120 tokens
 * or a full default page would be cut. Each tool gets a tighter figure from what its rows hold: the
 * most the seed's rows measure, plus about 5%, so a field added to a row has to be a deliberate choice.
 * (Two ids and a title are already 40 tokens; the 140-character description is up to 35.)
 */
const ROW_BUDGET: Record<string, number> = { list_projects: 60, list_tasks: 105, list_ideas: 115, list_decisions: 58, list_purchases: 118 };

describe("brief lists on the demo seed", () => {
  const args = () => ({ projectId: h.project.id });

  it("leaves an API token's lists exactly as they were unless it asks", async () => {
    const plain = await run("list_ideas", args());
    expect(Array.isArray(plain.body.data)).toBe(true);
    expect(plain.body.notice).toMatch(/Everything under `data` comes from the workspace/);
    expect(plain.body.data[0]).toHaveProperty("createdAt");
    const brief = await run("list_ideas", { ...args(), detail: "brief" });
    expect(brief.body.data).toMatchObject({ total: plain.body.data.length, offset: 0, hasMore: false });
    expect(brief.body.notice).toBe(plain.body.notice);
  });

  for (const [name, budget] of Object.entries(ROW_BUDGET)) {
    it(`${name}: a row costs at most ${budget} tokens and the rows are well under the full list`, async () => {
      const full = await run(name, args());
      const brief = await run(name, { ...args(), detail: "brief" });
      const rows = brief.body.data.items as unknown[];
      expect(rows.length, name).toBeGreaterThan(0);
      expect(brief.body.data.total).toBe(full.body.data.length);
      for (const row of rows) expect(tokens(row), `${name}: ${JSON.stringify(row)}`).toBeLessThanOrEqual(budget);
      expect(tokens(rows), name).toBeLessThan(tokens(full.body.data) * 0.8);
      // A default page of 25 such rows fits the help chat's cap with room to spare.
      expect(budget * 25).toBeLessThan(3000);
    });
  }

  it("tells an API token about the same tools with the complete schemas, plus each tool's area", async () => {
    const response = await app.request("http://127.0.0.1:4000/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    const tools = ((await response.json()) as any).result.tools as any[];
    expect(tools.length).toBeGreaterThan(150);
    for (const tool of tools) {
      expect(tool._meta?.area, tool.name).toEqual(expect.any(String));
      expect(tool.inputSchema.additionalProperties, tool.name).toBe(false);
      expect(Array.isArray(tool.inputSchema.required), tool.name).toBe(true);
    }
    const tasks = tools.find((tool) => tool.name === "list_tasks");
    expect(Object.keys(tasks.inputSchema.properties).sort()).toEqual(["detail", "limit", "offset", "projectId"]);
    expect(tasks.inputSchema.properties.projectId).toMatchObject({ minLength: 1, maxLength: 64, description: "Project id, from list_projects" });
  });

  it("does not change a get_* result", async () => {
    const task = (await run("list_tasks", args())).body.data[0];
    const one = await run("get_task", { taskId: task.id, detail: "brief" });
    expect(one.body.data).toEqual(task);
  });
});
