import type { MiddlewareHandler } from "hono";

// A caller-supplied id is accepted so a gateway or load balancer can correlate
// its own logs with ours, but only in this safe shape: anything else is
// replaced, so a request can never inject arbitrary text into logs or headers.
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

export function newRequestId(): string {
  return globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

/** Tags every request with an id, returned as `X-Request-Id` and quoted in error responses. */
export const requestId: MiddlewareHandler<{ Variables: { requestId?: string } }> = async (c, next) => {
  const supplied = c.req.header("x-request-id");
  const id = supplied && SAFE_REQUEST_ID.test(supplied) ? supplied : newRequestId();
  c.set("requestId", id);
  c.header("X-Request-Id", id);
  await next();
};
