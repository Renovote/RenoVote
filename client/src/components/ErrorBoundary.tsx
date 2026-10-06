import { Component, type ErrorInfo, type ReactNode } from "react";
import { ServerErrorScreen } from "@/components/ErrorScreen";
import { hasErrorReporter, newReference, reportError } from "@/lib/errorReporting";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Whether the fallback replaces the whole page (root) or just the content area (per page). */
  fullPage?: boolean;
  /** When this changes (e.g. the route), a failed boundary tries its children again. */
  resetKey?: unknown;
}

interface ErrorBoundaryState {
  failed: boolean;
  reference: string;
}

/**
 * Contains a render crash. People get a plain apology and a way out; nothing
 * about the error (message, stack, component names) is shown. The error goes to
 * the installed reporter (see errorReporting.ts) tagged with a short reference,
 * which is only displayed when a reporter exists to look it up.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false, reference: "" };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true, reference: newReference() };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, { source: "boundary", reference: this.state.reference });
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console -- development only
      console.error(info.componentStack);
    }
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false, reference: "" });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ServerErrorScreen
        fullPage={this.props.fullPage ?? true}
        reference={hasErrorReporter() ? this.state.reference : undefined}
      />
    );
  }
}
