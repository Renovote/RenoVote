/**
 * The demo banner's clock. A visitor's copy ends at a moment the server
 * decided, and the browser's own clock may be minutes off, so the remaining
 * time is the server's answer minus how long ago it was given, never the
 * server's timestamp compared with this machine's idea of now.
 */

export interface DemoSessionInfo {
  mode: "sandbox" | "shared";
  /** When the copy ends, on the server's clock (ms). */
  expiresAt?: number;
  lifetimeMs?: number;
  /** The server's clock when it answered (ms). */
  serverNow: number;
}

/** Ms left, given the answer and the client times it arrived and now. Never negative. */
export function remainingMs(info: DemoSessionInfo, receivedAtClient: number, nowClient: number): number {
  if (info.mode !== "sandbox" || info.expiresAt === undefined) return 0;
  const serverNowEstimate = info.serverNow + (nowClient - receivedAtClient);
  return Math.max(0, info.expiresAt - serverNowEstimate);
}

/** "3:59:12" for long spans, "4:09" under an hour. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}
