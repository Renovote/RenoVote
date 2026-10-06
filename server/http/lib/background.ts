import type { Context } from "hono";

/**
 * Runs work after the response has been sent, without making the visitor wait.
 * On Cloudflare Workers that is ctx.waitUntil, which keeps the Worker alive for up
 * to about 30 seconds after responding: enough for short calls, not for anything
 * that takes minutes. On Node there is no execution context and the promise simply
 * keeps running. A failure is logged and never reaches the visitor.
 */
export function runInBackground(c: Context, work: Promise<unknown>): void {
  const safe = work.catch((error) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "background_task_failed",
        error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { message: String(error) },
      }),
    );
  });
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    void safe; // Node: no ExecutionContext
  }
}
