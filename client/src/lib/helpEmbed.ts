// Host side of the in-app Help panel. The panel itself is served by the RenoVote
// control plane in an iframe; this file holds the pure rules for talking to it
// (see the control plane's docs-contract/help-embed.md). It has no UI and no I/O.

export const HELP_SOURCE = "renovote-help";
export const HELP_VERSION = 1;

export type HelpTheme = "light" | "dark";
export type HelpView = "contact" | "home";

export interface HelpDraft {
  subject?: string;
  body?: string;
}

export type HelpFrameMessage =
  | { type: "ready" }
  | { type: "token-request" }
  | { type: "close" }
  | { type: "resize"; height: number }
  | { type: "open-link"; href: string };

export interface HelpUser {
  email?: string;
  name?: string;
}

/** The origin of HELP_URL as the server reported it, or null when it is not a usable origin. */
export function helpOrigin(helpUrl: string | null | undefined): string | null {
  if (!helpUrl) return null;
  try {
    const url = new URL(helpUrl);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function helpFrameSrc(origin: string, theme: HelpTheme): string {
  return `${origin}/embed/help?v=${HELP_VERSION}&theme=${theme}`;
}

/**
 * A message from the frame, or null for anything that must be ignored. Both origin
 * checks are required: the message came from the frame's own window, and from the
 * help origin. Then the envelope (source, version) and the type must be known.
 */
export function parseHelpMessage(
  event: { source: unknown; origin: string; data: unknown },
  frameWindow: unknown,
  origin: string | null,
): HelpFrameMessage | null {
  if (!origin || !frameWindow || event.source !== frameWindow || event.origin !== origin) return null;
  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== "object") return null;
  if (data.source !== HELP_SOURCE || data.version !== HELP_VERSION) return null;

  switch (data.type) {
    case "ready":
    case "token-request":
    case "close":
      return { type: data.type };
    case "resize":
      return typeof data.height === "number" && Number.isFinite(data.height) && data.height > 0
        ? { type: "resize", height: data.height }
        : null;
    case "open-link":
      return typeof data.href === "string" ? { type: "open-link", href: data.href } : null;
    default:
      return null;
  }
}

/** The URL to open for an open-link request, only when it is an http(s) URL on the help origin. */
export function allowedHelpLink(href: string, origin: string): URL | null {
  try {
    const url = new URL(href, origin);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === origin ? url : null;
  } catch {
    return null;
  }
}

const PANEL_WIDTH = 392;
const PANEL_MAX_HEIGHT = 640;
const PANEL_MIN_HEIGHT = 120;
const MARGIN = 16;
const FULL_SCREEN_BELOW = 480;
const INSET = 8;
/** Space the mobile bottom navigation takes (it shows below 1024px wide). */
const BOTTOM_NAV_CLEARANCE = 64;
const BOTTOM_NAV_BELOW = 1024;

export interface HelpPanelLayout {
  mode: "floating" | "full";
  width: number | null;
  height: number | null;
  /** Gap from the viewport's right edge, px. */
  right: number;
  /** Gap from the viewport's bottom edge, px (the safe area is added in CSS). */
  bottom: number;
}

/** Space to keep clear below the launcher and panel, so they never cover the mobile navigation. */
export function helpBottomOffset(viewportWidth: number): number {
  return viewportWidth < BOTTOM_NAV_BELOW ? MARGIN + BOTTOM_NAV_CLEARANCE : MARGIN;
}

/** Wrapper height for a `resize` message: at most 640px and at most the viewport minus 32px. */
export function clampHelpHeight(height: number, viewportHeight: number, bottomOffset = MARGIN): number {
  const max = Math.max(PANEL_MIN_HEIGHT, Math.min(PANEL_MAX_HEIGHT, viewportHeight - MARGIN - bottomOffset));
  return Math.round(Math.min(max, Math.max(PANEL_MIN_HEIGHT, height)));
}

/**
 * Where the panel goes: 392px wide bottom-right with 16px margins, up to
 * min(640, viewport - 32) tall and as tall as the frame asked for; under 480px wide it
 * fills the viewport minus an 8px inset.
 */
export function helpPanelLayout(
  viewport: { width: number; height: number },
  contentHeight: number | null,
): HelpPanelLayout {
  if (viewport.width < FULL_SCREEN_BELOW) {
    return { mode: "full", width: null, height: null, right: INSET, bottom: INSET };
  }
  const bottom = helpBottomOffset(viewport.width);
  const height = clampHelpHeight(contentHeight ?? Number.POSITIVE_INFINITY, viewport.height, bottom);
  return { mode: "floating", width: Math.min(PANEL_WIDTH, viewport.width - MARGIN * 2), height, right: MARGIN, bottom };
}

/** The current page as the frame wants it: a path only, never a full URL or a query string. */
export function helpPagePath(location: { pathname: string }): string {
  return location.pathname.split(/[?#]/, 1)[0] || "/";
}

export function buildInitMessage(input: {
  user: HelpUser | null;
  page: string;
  theme: HelpTheme;
  view?: HelpView;
  draft?: HelpDraft;
  token?: string;
}) {
  return {
    source: HELP_SOURCE,
    version: HELP_VERSION,
    type: "init" as const,
    user: input.user,
    page: input.page,
    theme: input.theme,
    ...(input.view ? { view: input.view } : {}),
    ...(input.draft ? { draft: input.draft } : {}),
    ...(input.token ? { token: input.token } : {}),
  };
}

export function buildOpenMessage(view?: HelpView, draft?: HelpDraft) {
  return {
    source: HELP_SOURCE,
    version: HELP_VERSION,
    type: "open" as const,
    ...(view ? { view } : {}),
    ...(draft ? { draft } : {}),
  };
}

/**
 * The answer to `token-request`: a fresh help token and nothing else. Unlike `init` it does not
 * reset the view or the draft, so a chat in progress is left alone. With no token (the instance
 * cannot sign) the frame treats the user as unverified.
 */
export function buildTokenMessage(token?: string) {
  return { source: HELP_SOURCE, version: HELP_VERSION, type: "token" as const, ...(token ? { token } : {}) };
}

export function buildThemeMessage(theme: HelpTheme) {
  return { source: HELP_SOURCE, version: HELP_VERSION, type: "theme" as const, theme };
}

export interface HelpOpenRequest {
  view?: HelpView;
  draft?: HelpDraft;
}

/**
 * Reads the `rv-help-open` event's detail, keeping only what the contract allows. A
 * request that names no view is a "contact us", so it opens the contact view explicitly:
 * an `init` without a view would show the guides.
 */
export function parseHelpOpenDetail(detail: unknown): HelpOpenRequest {
  const value = (detail && typeof detail === "object" ? detail : {}) as Record<string, unknown>;
  const view: HelpView = value.view === "home" ? "home" : "contact";
  const subject = typeof value.subject === "string" ? value.subject : undefined;
  const body = typeof value.body === "string" ? value.body : undefined;
  const draft = subject !== undefined || body !== undefined ? { ...(subject !== undefined ? { subject } : {}), ...(body !== undefined ? { body } : {}) } : undefined;
  return { view, ...(draft ? { draft } : {}) };
}
