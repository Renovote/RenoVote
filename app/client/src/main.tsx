import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { isTestModeEnabled } from "./lib/testMode";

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

createRoot(rootElement).render(<App />);
