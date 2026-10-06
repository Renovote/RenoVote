// A seam for plugging in error monitoring (Sentry, Datadog, an internal
// collector). Nothing is sent anywhere by default: with no reporter installed
// the only effect is a console line in development. Call setErrorReporter()
// once at startup to send errors on; reporters must never throw or block.
export type ErrorSource = "boundary" | "unhandledrejection" | "window-error";
export interface ErrorContext {
  source: ErrorSource;
  /** Short id shown to the person on the error screen, so support can find this report. */
  reference?: string;
}
export type ErrorReporter = (error: unknown, context: ErrorContext) => void;

let reporter: ErrorReporter | null = null;

export function setErrorReporter(next: ErrorReporter | null): void {
  reporter = next;
}

export function hasErrorReporter(): boolean {
  return reporter !== null;
}

/** An 8-character hex id, small enough to read out over the phone. */
export function newReference(): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function reportError(error: unknown, context: ErrorContext): void {
  try {
    reporter?.(error, context);
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console -- development only
      console.error(`[${context.source}]`, error);
    }
  } catch {
    // The error path must never throw.
  }
}
