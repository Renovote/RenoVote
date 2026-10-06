import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { reportError } from "./lib/errorReporting";
import "./index.css";
import { isTestModeEnabled } from "./lib/testMode";

// Last-resort catches for anything React's boundaries can't see (async callbacks,
// event handlers, rejected promises). They go to the error reporter, if one is installed.
window.addEventListener("unhandledrejection", (event) => reportError(event.reason, { source: "unhandledrejection" }));
window.addEventListener("error", (event) => reportError(event.error ?? event.message, { source: "window-error" }));

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Unable to locate root element for React application");
}

const testModeActive = isTestModeEnabled();

if (testModeActive) {
  document.documentElement.dataset.testMode = "true";
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console -- surfaced intentionally for onboarding
    console.info("RenoVote running in TEST_MODE. Using local fixtures for data access.");
  }
}

createRoot(rootElement).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
