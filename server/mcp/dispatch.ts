import { runAsUser } from "../http/middleware/auth";
import type { AuthenticatedUser } from "../auth";
import { MAX_UPLOAD_BYTES, pathParams, type McpToolSpec } from "./tools";
import { briefPage, isListTool, readListView } from "./brief";
import { shapeResult, type ResultSource } from "./shape";

export interface DispatchContext {
  /** The app itself: tools are internal requests to its own routes. */
  fetchApp: (request: Request) => Response | Promise<Response>;
  origin: string;
  user: AuthenticatedUser;
  /** Who is calling: the help chat gets lists in brief by default, and a lighter result envelope. */
  source?: ResultSource;
}

export interface DispatchResult {
  ok: boolean;
  status: number;
  /** Already shaped for the model. */
  result: ReturnType<typeof shapeResult>;
  /** The route that was called, for the audit log. */
  method: string;
  path: string;
}

function appendForm(form: FormData, body: Record<string, unknown>) {
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue;
    form.append(key, typeof value === "string" ? value : JSON.stringify(value));
  }
}

/** Runs one tool as the token's owner, through the normal routes. */
export async function dispatchTool(spec: McpToolSpec, args: Record<string, unknown>, ctx: DispatchContext): Promise<DispatchResult> {
  let path = spec.path;
  for (const name of pathParams(spec.path)) {
    const value = args[name];
    if (typeof value !== "string" || !value) throw new Error(`Missing ${name}`);
    path = path.replace(`:${name}`, encodeURIComponent(value));
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries((args.query as Record<string, unknown> | undefined) ?? {})) {
    if (value !== undefined && value !== null) search.set(key, String(value));
  }
  const url = `${ctx.origin}${path}${search.size ? `?${search}` : ""}`;

  const headers = new Headers({ accept: "application/json", origin: ctx.origin });
  let body: BodyInit | undefined;
  const payload = args.body as Record<string, unknown> | undefined;
  if (spec.upload) {
    const form = new FormData();
    const file = args.file as { filename?: unknown; contentType?: unknown; dataBase64?: unknown } | undefined;
    if (file) {
      if (typeof file.filename !== "string" || typeof file.contentType !== "string" || typeof file.dataBase64 !== "string") throw new Error("`file` needs filename, contentType and dataBase64");
      if (file.dataBase64.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 8) throw new Error(`The file is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
      const bytes = Uint8Array.from(atob(file.dataBase64), (char) => char.charCodeAt(0));
      if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error(`The file is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
      form.append(spec.upload.field, new Blob([bytes], { type: file.contentType }), file.filename);
    } else if (!spec.upload.optional) {
      throw new Error("Missing file");
    }
    if (payload) appendForm(form, payload);
    body = form;
  } else if (spec.method !== "GET" && payload) {
    if (spec.encoding === "form") {
      const form = new FormData();
      appendForm(form, payload);
      body = form;
    } else {
      headers.set("content-type", "application/json");
      body = JSON.stringify(payload);
    }
  } else if (spec.method !== "GET") {
    headers.set("content-type", "application/json");
    body = "{}";
  }

  const response = await ctx.fetchApp(runAsUser(new Request(url, { method: spec.method, headers, body }), ctx.user));
  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON (a plain error page); the shaper treats it as text.
  }
  if (response.ok && spec.summarize) parsed = spec.summarize(parsed);
  const source = ctx.source ?? "token";
  if (response.ok && isListTool(spec) && Array.isArray(parsed)) {
    const view = readListView(args, source);
    if (view.detail === "brief") {
      const page = briefPage(spec, parsed, view);
      return { ok: true, status: response.status, result: shapeResult(response.status, page.rows, { source, page: { total: page.total, offset: page.offset } }), method: spec.method, path };
    }
  }
  return { ok: response.ok, status: response.status, result: shapeResult(response.status, parsed, { source }), method: spec.method, path };
}
