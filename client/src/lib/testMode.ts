const TRUTHY_VALUES = new Set(["1", "true", "yes", "on"]);

function readEnvFlag(): boolean {
  const raw = (import.meta.env.VITE_TEST_MODE ?? import.meta.env.TEST_MODE ?? "") as string;
  if (typeof raw !== "string") {
    return false;
  }
  return TRUTHY_VALUES.has(raw.toLowerCase());
}

function readUrlFlag(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("testMode") ?? params.get("test");
    if (value === null) {
      return false;
    }

    if (value === "") {
      return true;
    }

    return TRUTHY_VALUES.has(value.toLowerCase());
  } catch {
    return false;
  }
}

let memoized: boolean | undefined;

export function isTestModeEnabled(): boolean {
  if (typeof memoized === "boolean") {
    return memoized;
  }
  memoized = readEnvFlag() || readUrlFlag();
  if (typeof window !== "undefined") {
    (window as typeof window & { __RENOVOTE_TEST_MODE__?: boolean }).__RENOVOTE_TEST_MODE__ = memoized;
  }
  return memoized;
}

export function resetTestModeMemoization(): void {
  memoized = undefined;
}
