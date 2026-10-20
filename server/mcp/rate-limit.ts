/**
 * A fixed-window limiter per key, in memory. Good enough on Node; on a Worker each
 * isolate has its own counts, so there it is a floor, not a guarantee. A shared
 * store (a Rate Limiting binding or a counter in the tenant database) is the
 * follow-up that makes the limit exact.
 */
const windows = new Map<string, { start: number; count: number }>();

export function takeToken(key: string, limit: number, windowMs = 60_000, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
  const current = windows.get(key);
  if (!current || now - current.start >= windowMs) {
    if (windows.size > 5000) windows.clear();
    windows.set(key, { start: now, count: 1 });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  current.count += 1;
  if (current.count > limit) return { allowed: false, retryAfterSeconds: Math.ceil((windowMs - (now - current.start)) / 1000) };
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimits(): void {
  windows.clear();
}
