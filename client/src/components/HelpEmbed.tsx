import { useCallback, useEffect, useRef, useState } from "react";
import { CircleHelp } from "lucide-react";
import { helpUserName } from "@contracts/help";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import {
  allowedHelpLink,
  buildInitMessage,
  buildOpenMessage,
  buildThemeMessage,
  buildTokenMessage,
  helpBottomOffset,
  helpFrameSrc,
  helpOrigin,
  helpPagePath,
  helpPanelLayout,
  parseHelpMessage,
  parseHelpOpenDetail,
  type HelpOpenRequest,
  type HelpTheme,
} from "@/lib/helpEmbed";

const PANEL_ID = "help-panel";

function currentTheme(): HelpTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

async function fetchHelpToken(): Promise<string | undefined> {
  try {
    const response = await apiRequest("POST", "/api/help/token");
    const body = (await response.json()) as { token?: string };
    return body.token;
  } catch {
    // The panel works without a token; its messages just arrive marked unverified.
    return undefined;
  }
}

/**
 * The launcher and frame for the Help panel. The panel's UI is entirely the control
 * plane's: this only draws a button and a bordered wrapper around an iframe, and
 * passes the signed-in user across. Renders nothing, and requests nothing, when the
 * server reports help as off.
 */
export function HelpEmbed() {
  const { features } = useAuth();
  const origin = features.help ? helpOrigin(features.helpUrl) : null;
  return origin ? <HelpPanel origin={origin} /> : null;
}

function HelpPanel({ origin }: { origin: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  // The frame is only created the first time the panel is opened.
  const [frameSrc, setFrameSrc] = useState<string | null>(null);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const [theme, setTheme] = useState<HelpTheme>(currentTheme);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));

  const frameRef = useRef<HTMLIFrameElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(false);
  const readyRef = useRef(false);
  const pendingRef = useRef<HelpOpenRequest | undefined>(undefined);
  const themeRef = useRef(theme);
  const userRef = useRef(user);
  themeRef.current = theme;
  userRef.current = user;

  const post = useCallback(
    (message: unknown) => frameRef.current?.contentWindow?.postMessage(message, origin),
    [origin],
  );

  const sendInit = useCallback(async () => {
    const request = pendingRef.current;
    pendingRef.current = undefined;
    const token = await fetchHelpToken();
    const current = userRef.current;
    const name = current ? helpUserName(current) : undefined;
    post(
      buildInitMessage({
        user: current ? { email: current.email, ...(name ? { name } : {}) } : null,
        page: helpPagePath(window.location),
        theme: themeRef.current,
        view: request?.view,
        draft: request?.draft,
        token,
      }),
    );
  }, [post]);

  // The help chat asks for a new token when its own has expired (they live ten minutes), and
  // must be answered without disturbing what it is showing.
  const sendToken = useCallback(async () => {
    post(buildTokenMessage(await fetchHelpToken()));
  }, [post]);

  const openPanel = useCallback(
    (request?: HelpOpenRequest) => {
      const wasOpen = openRef.current;
      openRef.current = true;
      setOpen(true);
      if (!frameRef.current) {
        // First open: the frame loads, says `ready`, and gets its init then.
        pendingRef.current = request;
        setFrameSrc((existing) => existing ?? helpFrameSrc(origin, themeRef.current));
      } else if (!readyRef.current) {
        pendingRef.current = request;
      } else if (wasOpen) {
        post(buildOpenMessage(request?.view, request?.draft));
      } else {
        pendingRef.current = request;
        void sendInit();
      }
    },
    [origin, post, sendInit],
  );

  const closePanel = useCallback(() => {
    openRef.current = false;
    setOpen(false);
  }, []);

  // The launcher is hidden while the panel is open, so focus goes back to it once it is visible again.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (wasOpenRef.current && !open) launcherRef.current?.focus();
    wasOpenRef.current = open;
  }, [open]);

  // Messages from the frame. Anything not from this frame and this origin is ignored.
  useEffect(() => {
    if (!frameSrc) return;
    const onMessage = (event: MessageEvent) => {
      const message = parseHelpMessage(event, frameRef.current?.contentWindow, origin);
      if (!message) return;
      switch (message.type) {
        case "ready":
          readyRef.current = true;
          void sendInit();
          break;
        case "token-request":
          void sendToken();
          break;
        case "close":
          closePanel();
          break;
        case "resize":
          setContentHeight(message.height);
          break;
        case "open-link": {
          const url = allowedHelpLink(message.href, origin);
          if (url) window.open(url.href, "_blank", "noopener,noreferrer");
          break;
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [frameSrc, origin, sendInit, sendToken, closePanel]);

  // Other parts of the app (and the control plane's own code) can ask for the panel.
  useEffect(() => {
    const onHelpOpen = (event: Event) => {
      const detail = (event as CustomEvent).detail as { handled?: boolean } | undefined;
      if (detail && typeof detail === "object") detail.handled = true;
      openPanel(parseHelpOpenDetail(detail));
    };
    window.addEventListener("rv-help-open", onHelpOpen);
    return () => window.removeEventListener("rv-help-open", onHelpOpen);
  }, [openPanel]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePanel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closePanel]);

  // Follow the app's theme: it toggles a class on <html>.
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(currentTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (readyRef.current) post(buildThemeMessage(theme));
  }, [theme, post]);

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const layout = helpPanelLayout(viewport, contentHeight);
  const bottom = `calc(${layout.bottom}px + env(safe-area-inset-bottom))`;

  return (
    <>
      {frameSrc && (
        <div
          id={PANEL_ID}
          hidden={!open}
          className="fixed z-[45] overflow-hidden rounded-lg border border-border bg-card shadow-xl"
          style={
            layout.mode === "full"
              ? { top: layout.right, left: layout.right, right: layout.right, bottom }
              : { width: layout.width!, height: layout.height!, right: layout.right, bottom }
          }
        >
          {/* The panel needs scripts and its own origin to run, and forms for the contact view; nothing else. */}
          <iframe
            ref={frameRef}
            src={frameSrc}
            title="RenoVote help"
            sandbox="allow-scripts allow-same-origin allow-forms"
            className="block h-full w-full border-0"
          />
        </div>
      )}
      <Button
        ref={launcherRef}
        type="button"
        size="icon"
        className={cn("h-12 w-12 rounded-full shadow-lg", open && "invisible")}
        // Inline, because Button's hover-elevate rule sets position: relative and z-index: 0 with
        // more specificity than the utility classes, which would leave the launcher in the page flow.
        style={{
          position: "fixed",
          zIndex: 45,
          right: 16,
          bottom: `calc(${helpBottomOffset(viewport.width)}px + env(safe-area-inset-bottom))`,
        }}
        aria-label="Help"
        aria-expanded={open}
        aria-controls={frameSrc ? PANEL_ID : undefined}
        onClick={() => (open ? closePanel() : openPanel())}
        data-testid="button-help"
      >
        <CircleHelp className="!h-6 !w-6" aria-hidden="true" />
      </Button>
    </>
  );
}
