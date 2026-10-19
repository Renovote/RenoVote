import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatCountdown, remainingMs, type DemoSessionInfo } from "@/lib/demoCountdown";

const SESSION_KEY = ["/api/demo/session"];

/**
 * Shown only in the public demo. Says what the demo is, how long the visitor's
 * own copy lasts, and gives them a way to start over now. When the time runs
 * out it starts over by itself, so a visitor who left a tab open comes back to
 * a working demo and not to a screen of refused saves.
 */
export function DemoBanner() {
  const { data: info, dataUpdatedAt } = useQuery<DemoSessionInfo>({
    queryKey: SESSION_KEY,
    queryFn: async () => (await apiRequest("GET", "/api/demo/session")).json(),
    // The deadline is fixed for a copy; no need to ask again until it is replaced.
    staleTime: Infinity,
  });
  const [now, setNow] = useState(() => Date.now());
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expiredHandled = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function startOver() {
    setResetting(true);
    setError(null);
    try {
      await apiRequest("POST", "/api/demo/reset");
      // Everything on screen belongs to the old copy. Start the app over.
      queryClient.clear();
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset. Try again in a moment.");
      setResetting(false);
    }
  }

  const left = info ? remainingMs(info, dataUpdatedAt, now) : 0;
  const sandbox = info?.mode === "sandbox";

  useEffect(() => {
    if (sandbox && info && left <= 0 && !expiredHandled.current) {
      expiredHandled.current = true;
      void startOver();
    }
    // startOver is stable for this purpose: it only reads state set above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sandbox, left]);

  if (!info) return null;

  return (
    <div className="demo-banner" role="status" data-testid="demo-banner" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "10px 16px", margin: "0 0 16px", border: "1px solid hsl(var(--border))", borderRadius: 12, background: "hsl(var(--muted))", fontSize: 14 }}>
      {sandbox ? (
        <>
          <span>
            <strong>This is a demo.</strong> Change anything: your copy is private to you and resets in{" "}
            <strong data-testid="demo-countdown" style={{ fontVariantNumeric: "tabular-nums" }}>{formatCountdown(left)}</strong>.{" "}
            The public showcase is fixed, so changing or publishing here won&apos;t update it.
          </span>
          <Button size="sm" variant="outline" onClick={startOver} disabled={resetting} style={{ marginLeft: "auto" }}>
            <RotateCcw data-icon="inline-start" /> {resetting ? "Resetting…" : "Reset now"}
          </Button>
        </>
      ) : (
        <>
          <span>
            <strong>This is the shared demo, read-only.</strong> Get your own copy to try changing things.
          </span>
          <Button size="sm" onClick={startOver} disabled={resetting} style={{ marginLeft: "auto" }}>
            {resetting ? "Starting…" : "Get my own copy"}
          </Button>
        </>
      )}
      {error && <span role="alert" style={{ flexBasis: "100%", color: "hsl(var(--destructive))" }}>{error}</span>}
    </div>
  );
}
