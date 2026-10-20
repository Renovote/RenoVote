import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServerHarness } from "./helpers/server-harness";

// Each domain's tools, driven through POST /mcp as a contributor, so the route
// behind every tool is exercised with the arguments the tool describes.
process.env.MCP_REQUESTS_PER_MINUTE = "100000";

type Harness = Awaited<ReturnType<typeof startServerHarness>>;
let h: Harness;
let app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
let secret = "";
let projectId = "";
let phaseId = "";

const ORIGIN = "http://127.0.0.1:4000";

beforeAll(async () => {
  h = await startServerHarness("mcp-domains");
  await h.signInAsDemo();
  const { createApp } = await import("../../server/http/app");
  app = createApp();
  const created = await h.request<{ secret: string }>("POST", "/api/mcp-tokens", { name: "domains", role: "contributor" });
  secret = created.json!.secret;
  projectId = h.project.id;
  phaseId = (await h.storage.getPhasesByProjectId(projectId))[0].id;
}, 60_000);

afterAll(async () => {
  await h?.close();
});

let rpcId = 0;
async function run(name: string, args: Record<string, unknown> = {}) {
  const response = await app.request(`${ORIGIN}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${secret}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: (rpcId += 1), method: "tools/call", params: { name, arguments: args } }),
  });
  const envelope = (await response.json()) as any;
  const result = envelope.result;
  const raw: string = result.content[0].text;
  let parsed: any = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // A plain message (unknown tool, missing argument).
  }
  return { isError: Boolean(result.isError), status: parsed?.status as number | undefined, data: parsed?.data, raw };
}

/** Runs a tool and requires a success. */
async function ok(name: string, args: Record<string, unknown> = {}) {
  const result = await run(name, args);
  expect(result.status, `${name}: ${result.raw.slice(0, 300)}`).toBeLessThan(300);
  return result.data;
}

describe("addresses and projects", () => {
  it("creates and edits an address and a project, archives and restores the project", async () => {
    const address = await ok("create_address", { body: { name: "Lake house", street: "9 Shore Rd", city: "Duluth", country: "United States" } });
    expect(address.name).toBe("Lake house");
    expect((await ok("list_addresses")).map((a: any) => a.id)).toContain(address.id);
    expect((await ok("update_address", { addressId: address.id, body: { city: "Minneapolis" } })).city).toBe("Minneapolis");

    const project = await ok("create_project", { body: { addressId: address.id, name: "Boathouse", isPublic: false } });
    expect(project.ownerId).toBe(h.ownerId);
    expect((await ok("update_project", { projectId: project.id, body: { name: "Boathouse refit", estimatedBudget: "40000" } })).name).toBe("Boathouse refit");
    await ok("set_default_project", { projectId: project.id });
    expect((await ok("archive_project", { projectId: project.id })).isArchived).toBeTruthy();
    expect((await ok("unarchive_project", { projectId: project.id })).isArchived).toBeFalsy();
    await ok("archive_address", { addressId: address.id });
    await ok("unarchive_address", { addressId: address.id });
  });

  it("never offers to delete a whole project or address", async () => {
    expect((await run("delete_project", { projectId })).isError).toBe(true);
    expect((await run("delete_address", { addressId: h.project.addressId })).isError).toBe(true);
  });
});

describe("phases, tasks and costs", () => {
  it("runs a phase and a task through their life", async () => {
    const phase = await ok("create_phase", { body: { projectId, name: "Landscaping", estimatedCost: "1000" } });
    expect((await ok("update_phase", { phaseId: phase.id, body: { name: "Landscaping and fence" } })).name).toBe("Landscaping and fence");
    const task = await ok("create_task", { body: { projectId, phaseId: phase.id, name: "Dig beds", status: "pending", progress: 0 } });
    expect((await ok("list_phase_tasks", { phaseId: phase.id })).map((x: any) => x.id)).toContain(task.id);
    await ok("update_task", { taskId: task.id, body: { status: "in_progress", progress: 30 } });
    await ok("set_task_visibility", { taskId: task.id, body: { isPublic: true } });
    await ok("set_phase_visibility", { phaseId: phase.id, body: { isPublic: true } });
    await ok("set_task_visibility_override", { taskId: task.id, body: { showPrice: false } });
    expect((await ok("get_task_visibility_override", { taskId: task.id })).showPrice).toBeFalsy();
    await ok("clear_task_visibility_override", { taskId: task.id });
    await ok("set_phase_visibility_override", { phaseId: phase.id, body: { showProgress: false } });
    await ok("clear_phase_visibility_override", { phaseId: phase.id });

    const cost = await ok("add_task_cost", { taskId: task.id, body: { amount: "250.50", description: "Soil" } });
    expect((await ok("update_task_cost", { taskCostId: cost.id, body: { amount: "300" } })).amount).toBeDefined();
    expect((await ok("list_task_costs", { taskId: task.id })).length).toBe(1);
    await ok("delete_task_cost", { taskCostId: cost.id });

    await ok("archive_task", { taskId: task.id });
    await ok("unarchive_task", { taskId: task.id });
    await ok("delete_task", { taskId: task.id });
    await ok("archive_phase", { phaseId: phase.id });
    await ok("unarchive_phase", { phaseId: phase.id });
    await ok("delete_phase", { phaseId: phase.id });
    expect((await h.storage.getPhase(phase.id))).toBeUndefined();
  });

  it("manages cost items, which feed the budget", async () => {
    const item = await ok("create_cost_item", { body: { phaseId, category: "Permits", estimatedCost: "500", actualCost: "450" } });
    await ok("update_cost_item", { costItemId: item.id, body: { actualCost: "475" } });
    expect((await ok("list_phase_cost_items", { phaseId })).map((x: any) => x.id)).toContain(item.id);
    expect((await ok("list_project_cost_items", { projectId })).map((x: any) => x.id)).toContain(item.id);
    await ok("delete_cost_item", { costItemId: item.id });
  });
});

describe("ideas, categories, vendors and featured items", () => {
  it("runs an idea through categories, rooms, scores, visibility and features", async () => {
    const category = await ok("create_category", { projectId, body: { name: "Lighting" } });
    await ok("update_category", { categoryId: category.id, body: { name: "Lighting and power" } });
    const room = await ok("create_floorplan_room", { body: { addressId: h.project.addressId, projectId, name: "Porch", x: "10", y: "10" } });

    const idea = await ok("create_idea", { body: { projectId, title: "Pendant lights", description: "Over the bench", estimatedCost: "300" } });
    expect(idea.title).toBe("Pendant lights");
    await ok("update_idea", { ideaId: idea.id, body: { description: "Over the island", verified: true } });
    await ok("set_idea_categories", { ideaId: idea.id, body: { categoryIds: [category.id] } });
    await ok("set_idea_rooms", { ideaId: idea.id, body: { roomIds: [room.id] } });
    await ok("set_idea_score", { ideaId: idea.id, body: { score: 8 } });
    expect((await ok("list_ideas", { projectId })).find((i: any) => i.id === idea.id).myScore).toBe(8);
    await ok("clear_idea_score", { ideaId: idea.id });
    await ok("set_idea_visibility", { ideaId: idea.id, body: { isPublic: true } });
    await ok("set_idea_visibility_override", { ideaId: idea.id, body: { showPrice: true } });
    await ok("clear_idea_visibility_override", { ideaId: idea.id });
    await ok("bulk_set_idea_visibility", { phaseId, body: { isPublic: false } });

    const featured = await ok("add_featured_item", { ideaId: idea.id, body: { name: "Brass pendant", observedPrice: "120.00" } });
    await ok("update_featured_item", { featuredItemId: featured.id, body: { name: "Brass pendant, small" } });
    expect((await ok("list_featured_items", { projectId })).map((x: any) => x.id)).toContain(featured.id);
    await ok("delete_featured_item", { featuredItemId: featured.id });

    await ok("archive_idea", { ideaId: idea.id });
    await ok("unarchive_idea", { ideaId: idea.id });
    await ok("delete_idea", { ideaId: idea.id });
    await ok("delete_floorplan_room", { roomId: room.id });
    await ok("delete_category", { categoryId: category.id });
  });

  it("manages vendors", async () => {
    const vendor = await ok("create_vendor", { body: { projectId, businessName: "Acme Electric", contactName: "Sam" } });
    await ok("update_vendor", { vendorId: vendor.id, body: { contactName: "Sam Lee" } });
    expect((await ok("list_vendors", { projectId })).map((v: any) => v.id)).toContain(vendor.id);
    await ok("list_vendor_costs", { vendorId: vendor.id });
    await ok("delete_vendor", { vendorId: vendor.id });
  });
});

describe("floorplan and task rooms", () => {
  it("draws, links, unlinks and removes a room", async () => {
    const room = await ok("create_floorplan_room", { body: { addressId: h.project.addressId, projectId, name: "Shed", x: "20", y: "30", color: "#112233" } });
    expect((await ok("update_floorplan_room", { roomId: room.id, body: { name: "Garden shed" } })).name).toBe("Garden shed");
    const task = await ok("create_task", { body: { projectId, phaseId, name: "Paint shed", status: "pending", progress: 0 } });
    const link = await ok("link_task_room", { taskId: task.id, body: { roomId: room.id } });
    expect((await ok("list_task_rooms", { taskId: task.id })).length).toBe(1);
    await ok("unlink_task_room", { taskRoomId: link.id });
    await ok("delete_floorplan_room", { roomId: room.id });
    await ok("delete_task", { taskId: task.id });
  });
});

describe("decisions", () => {
  it("builds a decision, picks candidates and works the lifecycle without a server error", async () => {
    const one = await ok("create_idea", { body: { projectId, title: "Oak floor" } });
    const two = await ok("create_idea", { body: { projectId, title: "Tile floor" } });
    const decision = await ok("create_decision", { projectId, body: { title: "Kitchen floor", slots: [{ name: "Floor" }] } });
    expect((await ok("list_decisions", { projectId })).map((d: any) => d.id)).toContain(decision.id);
    await ok("update_decision", { decisionId: decision.id, body: { description: "Which floor?" } });

    await ok("add_decision_slot", { decisionId: decision.id, body: { name: "Rug" } });
    const rug = (await ok("get_decision", { decisionId: decision.id })).slots.find((entry: any) => entry.name === "Rug");
    await ok("update_decision_slot", { decisionId: decision.id, slotId: rug.id, body: { name: "Area rug" } });
    await ok("remove_decision_slot", { decisionId: decision.id, slotId: rug.id });

    const loaded = await ok("get_decision", { decisionId: decision.id });
    const floorSlot = loaded.slots[0];
    await ok("set_slot_ideas", { decisionId: decision.id, slotId: floorSlot.id, body: { ideaIds: [one.id, two.id] } });
    await ok("list_decision_events", { decisionId: decision.id });

    // The later steps depend on who may vote and when; each must answer, none may fall over.
    for (const [tool, args] of [
      ["open_decision", {}],
      ["get_decision_ballot", {}],
      ["close_decision_round", {}],
      ["get_decision_results", {}],
      ["mark_ready_for_next_round", {}],
      ["force_revote", {}],
      ["send_to_drawing_board", { body: { reason: "Not sure yet" } }],
      ["reopen_decision", { body: { reason: "New quote" } }],
    ] as Array<[string, Record<string, unknown>]>) {
      const result = await run(tool, { decisionId: decision.id, ...args });
      expect(result.status ?? 0, `${tool}: ${result.raw.slice(0, 200)}`).toBeLessThan(500);
    }
    await ok("delete_decision", { decisionId: decision.id });
  });

  it("starts a conversation about what a room is for", async () => {
    const room = await ok("create_floorplan_room", { body: { addressId: h.project.addressId, projectId, name: "Den", x: "40", y: "40" } });
    const started = await run("start_room_use_decision", { projectId, roomId: room.id, body: { pickCount: 1 } });
    expect(started.status ?? 0).toBeLessThan(500);
    expect((await ok("list_room_uses", { projectId })) !== undefined).toBe(true);
  });
});

describe("publishing", () => {
  it("publishes, snapshots and lists versions", async () => {
    await ok("update_visibility_settings", { projectId, body: { showVendorsPublic: true } });
    const published = await run("publish_project", { projectId, body: { description: "First" } });
    expect(published.status ?? 0, published.raw.slice(0, 300)).toBeLessThan(500);
    await ok("create_snapshot", { projectId, body: { description: "Checkpoint" } });
    const versions = await ok("list_published_versions", { projectId });
    expect(versions.length).toBeGreaterThan(0);
    // A summary: the version's own facts and counts, not the full copy of the showcase.
    for (const version of versions) {
      expect(version.id).toBeDefined();
      expect(version.versionNumber).toBeDefined();
      expect(version.phasesCount).toBeGreaterThanOrEqual(0);
      for (const bulky of ["phases", "tasks", "ideas", "visibilitySettings", "projectSnapshot", "costItems"]) expect(version).not.toHaveProperty(bulky);
    }
    expect(JSON.stringify(versions).length).toBeLessThan(5000);
    await ok("get_latest_published_version", { projectId });
    await ok("get_changes_summary", { projectId });
    await ok("get_visibility_settings", { projectId });
    const draft = await ok("create_draft_snapshot", { projectId, body: { name: "Before changes" } });
    expect((await ok("list_draft_snapshots", { projectId })).length).toBeGreaterThan(0);
    await ok("delete_draft_snapshot", { projectId, snapshotId: draft.id });
  });
});

// 1x1 transparent PNG
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("your account, plan and tokens", () => {
  it("reads and updates your profile, and reads plan usage", async () => {
    expect((await ok("get_me")).id).toBe(h.ownerId);
    expect((await ok("update_me", { body: { preferredCurrency: "EUR" } })).preferredCurrency).toBe("EUR");
    await ok("update_me", { body: { preferredCurrency: "USD" } });
    await ok("get_plan_features");
    await ok("get_plan_usage");
    await ok("list_plan_reconciliation_events");
  });

  it("manages MCP tokens, and reads what MCP changed", async () => {
    const created = await ok("create_mcp_token", { body: { name: "made by mcp", role: "read_only", expiresInDays: 7 } });
    expect(created.secret.startsWith("rvmcp_")).toBe(true);
    expect((await ok("list_mcp_tokens")).tokens.map((t: any) => t.id)).toContain(created.token.id);
    await ok("revoke_mcp_token", { tokenId: created.token.id });
    expect((await ok("list_mcp_activity")).activity.length).toBeGreaterThan(0);
  });
});

describe("people, access and email", () => {
  it("lists members and invitations, and works with invitations", async () => {
    await ok("list_project_members", { projectId });
    await ok("list_project_invitations", { projectId });
    await ok("list_address_members", { addressId: h.project.addressId });
    await ok("list_address_invitations", { addressId: h.project.addressId });
    const invited = await run("invite_to_project", { projectId, body: { email: "newperson@example.com", role: "viewer" } });
    expect(invited.status ?? 0, invited.raw.slice(0, 200)).toBeLessThan(500);
    const pending = await ok("list_project_invitations", { projectId });
    const mine = pending.find((invitation: any) => invitation.email === "newperson@example.com");
    if (mine) {
      await run("resend_project_invitation", { projectId, invitationId: mine.id });
      await ok("cancel_project_invitation", { projectId, invitationId: mine.id });
    }
    const addressInvited = await run("invite_to_address", { addressId: h.project.addressId, body: { email: "another@example.com", role: "viewer" } });
    expect(addressInvited.status ?? 0).toBeLessThan(500);
  });

  it("changes and removes a member, as the owner", async () => {
    const address = await h.storage.createAddress({ userId: h.ownerId, name: "Shared", street: "2 Share St", city: "Test", country: "US" });
    const project = await h.storage.createProject({ ownerId: h.ownerId, addressId: address.id, name: "Shared project", isPublic: false });
    const member = await h.storage.createProjectMember({ projectId: project.id, userId: "demo-collaborator", role: "viewer" });
    await ok("set_project_member_role", { projectId: project.id, memberId: member.id, body: { role: "collaborator" } });
    expect((await ok("list_project_members", { projectId: project.id })).length).toBeGreaterThan(0);
    await ok("remove_project_member", { projectId: project.id, memberId: member.id });
  });

  it("reads, customizes and resets an email template", async () => {
    const list = await ok("list_email_templates");
    const key = list.templates[0].key;
    expect((await run("preview_email_template", { key })).status).toBe(200);
    expect((await ok("set_email_template", { key, body: { subject: "Hello from MCP" } })).subject).toBe("Hello from MCP");
    await ok("reset_email_template", { key });
  });
});

describe("files, links and the public view", () => {
  it("uploads a vendor logo and a task photo from base64", async () => {
    const vendor = await ok("create_vendor", { body: { projectId, businessName: "Logo Co" } });
    const withLogo = await ok("upload_vendor_logo", { vendorId: vendor.id, file: { filename: "logo.png", contentType: "image/png", dataBase64: PNG } });
    expect(withLogo.logoUrl).toBeTruthy();

    const task = await ok("create_task", { body: { projectId, phaseId, name: "Photo task", status: "pending", progress: 0 } });
    const photo = await ok("add_task_photo", { taskId: task.id, file: { filename: "p.png", contentType: "image/png", dataBase64: PNG }, body: { caption: "Before" } });
    expect(photo.caption).toBe("Before");
    expect((await ok("list_task_photos", { taskId: task.id })).length).toBe(1);
    await ok("update_task_photo", { photoId: photo.id, body: { caption: "After" } });
    await ok("delete_task_photo", { photoId: photo.id });
    await ok("delete_vendor", { vendorId: vendor.id });
  });

  it("uploads project media and a floorplan, and refuses a file that is too big or malformed", async () => {
    const media = await ok("upload_project_media", { projectId, file: { filename: "m.png", contentType: "image/png", dataBase64: PNG } });
    expect(media.url).toBeTruthy();
    const floorplan = await run("upload_floorplan", { file: { filename: "f.png", contentType: "image/png", dataBase64: PNG }, body: { addressId: h.project.addressId } });
    expect(floorplan.status ?? 0, floorplan.raw.slice(0, 200)).toBeLessThan(300);

    const huge = await run("upload_project_media", { projectId, file: { filename: "big.png", contentType: "image/png", dataBase64: "A".repeat(11_300_000) } });
    expect(huge.isError).toBe(true);
    expect(huge.raw).toMatch(/8 MB|failed/i);
    expect((await run("upload_project_media", { projectId, file: { filename: "x" } })).isError).toBe(true);
    expect((await run("upload_project_media", { projectId })).isError).toBe(true);
  });

  it("reads the public showcase and fetches a link", async () => {
    await ok("list_public_addresses");
    await ok("get_public_branding");
    const probes = ["get_public_showcase", "get_public_showcase_phases", "get_public_showcase_ideas", "get_public_showcase_visibility_settings"];
    for (const tool of probes) expect((await run(tool, { projectId })).status ?? 0, tool).toBeLessThan(500);
    const scraped = await run("scrape_url", { body: { url: "http://127.0.0.1:1/product" } });
    expect(scraped.status ?? 0, "an internal address must be refused, not fetched").toBeGreaterThanOrEqual(400);
  });
});

describe("permanent deletes ask first", () => {
  it("refuses delete_project without confirm, deletes with it, and still obeys the owner rule", async () => {
    const mine = await ok("create_project", { body: { addressId: h.project.addressId, name: "Delete me", isPublic: false } });
    const without = await run("delete_project", { projectId: mine.id });
    expect(without.isError).toBe(true);
    expect(without.raw).toMatch(/confirm/i);
    expect(await h.storage.getProject(mine.id)).toBeDefined();
    await ok("delete_project", { projectId: mine.id, confirm: true });
    expect(await h.storage.getProject(mine.id)).toBeUndefined();

    const other = await h.storage.createAddress({ userId: "demo-collaborator", name: "Theirs", street: "3 Their St", city: "Test", country: "US" });
    const theirs = await h.storage.createProject({ ownerId: "demo-collaborator", addressId: other.id, name: "Not mine", isPublic: false });
    await h.storage.createProjectMember({ projectId: theirs.id, userId: h.ownerId, role: "collaborator" });
    const refused = await run("delete_project", { projectId: theirs.id, confirm: true });
    expect(refused.isError).toBe(true);
    expect(refused.status).toBe(403);
    expect(await h.storage.getProject(theirs.id)).toBeDefined();
  });

  it("deletes an address only with confirm", async () => {
    const address = await ok("create_address", { body: { name: "Temporary", street: "1 Gone St", city: "Test", country: "United States" } });
    expect((await run("delete_address", { addressId: address.id })).isError).toBe(true);
    await ok("delete_address", { addressId: address.id, confirm: true });
    expect(await h.storage.getAddress(address.id)).toBeUndefined();
  });
});

describe("reads that need no setup", () => {
  it("answers every read tool for the sample project without an error", async () => {
    const { MCP_TOOLS } = await import("../../server/mcp/tools");
    const taskId = (await h.storage.getTasksByProjectId(projectId))[0]?.id ?? "x";
    const ideaId = (await h.storage.getIdeasByProjectId(projectId))[0]?.id ?? "x";
    const values: Record<string, string> = { projectId, phaseId, taskId, ideaId, addressId: h.project.addressId, vendorId: "x", decisionId: "x", versionId: "x" };
    const failures: string[] = [];
    for (const tool of MCP_TOOLS.filter((entry) => entry.method === "GET")) {
      const args = Object.fromEntries([...tool.path.matchAll(/:([A-Za-z]+)/g)].map((m) => [m[1], values[m[1]] ?? "x"]));
      const result = await run(tool.name, args);
      if ((result.status ?? 500) >= 500) failures.push(`${tool.name}: ${result.status} ${result.raw.slice(0, 120)}`);
    }
    expect(failures).toEqual([]);
  });
});
