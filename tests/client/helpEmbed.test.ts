import { describe, expect, it } from "vitest";
import { PLACEHOLDER_USER_NAME, helpUserName } from "../../contracts/help";
import {
  allowedHelpLink,
  buildInitMessage,
  buildOpenMessage,
  buildThemeMessage,
  clampHelpHeight,
  helpFrameSrc,
  helpOrigin,
  helpPagePath,
  helpPanelLayout,
  parseHelpMessage,
  buildTokenMessage,
  parseHelpOpenDetail,
} from "../../client/src/lib/helpEmbed";

const ORIGIN = "https://help.example.test";
const frame = {};
const message = (data: unknown, overrides: Partial<{ source: unknown; origin: string }> = {}) => ({
  source: frame,
  origin: ORIGIN,
  data,
  ...overrides,
});
const envelope = (extra: Record<string, unknown>) => ({ source: "renovote-help", version: 1, ...extra });

describe("help frame messages", () => {
  it("accepts the four message types from the frame on the help origin", () => {
    expect(parseHelpMessage(message(envelope({ type: "ready" })), frame, ORIGIN)).toEqual({ type: "ready" });
    expect(parseHelpMessage(message(envelope({ type: "close" })), frame, ORIGIN)).toEqual({ type: "close" });
    expect(parseHelpMessage(message(envelope({ type: "resize", height: 320 })), frame, ORIGIN)).toEqual({ type: "resize", height: 320 });
    expect(parseHelpMessage(message(envelope({ type: "open-link", href: "/docs" })), frame, ORIGIN)).toEqual({ type: "open-link", href: "/docs" });
  });

  it("accepts a token request from the frame, and nothing else it might carry", () => {
    expect(parseHelpMessage(message(envelope({ type: "token-request" })), frame, ORIGIN)).toEqual({ type: "token-request" });
    expect(parseHelpMessage(message(envelope({ type: "token-request", token: "x" })), frame, ORIGIN)).toEqual({ type: "token-request" });
    expect(parseHelpMessage(message(envelope({ type: "token-request" }), { origin: "https://evil.example.test" }), frame, ORIGIN)).toBeNull();
  });

  it("builds the token answer with only the token, so it cannot reset the view", () => {
    expect(buildTokenMessage("abc")).toEqual({ source: "renovote-help", version: 1, type: "token", token: "abc" });
    expect(buildTokenMessage()).toEqual({ source: "renovote-help", version: 1, type: "token" });
    expect(buildTokenMessage("abc")).not.toHaveProperty("view");
    expect(buildTokenMessage("abc")).not.toHaveProperty("draft");
  });

  it("ignores a message that did not come from the frame's own window", () => {
    expect(parseHelpMessage(message(envelope({ type: "ready" }), { source: {} }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "ready" }), { source: null }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "ready" })), null, ORIGIN)).toBeNull();
  });

  it("ignores a message from another origin, even from the right window", () => {
    expect(parseHelpMessage(message(envelope({ type: "ready" }), { origin: "https://evil.example.test" }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "ready" }), { origin: `${ORIGIN}.evil.test` }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "ready" })), frame, null)).toBeNull();
  });

  it("ignores a wrong source, a wrong or missing version, and unknown types", () => {
    expect(parseHelpMessage(message({ source: "other", version: 1, type: "ready" }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message({ source: "renovote-help", version: 2, type: "ready" }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message({ source: "renovote-help", type: "ready" }), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "init" })), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "navigate" })), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({})), frame, ORIGIN)).toBeNull();
  });

  it("ignores data that is not an object, and malformed fields", () => {
    for (const data of [null, undefined, "ready", 42, JSON.stringify(envelope({ type: "ready" }))]) {
      expect(parseHelpMessage(message(data), frame, ORIGIN), String(data)).toBeNull();
    }
    expect(parseHelpMessage(message(envelope({ type: "resize", height: "300" })), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "resize", height: Number.NaN })), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "resize", height: -5 })), frame, ORIGIN)).toBeNull();
    expect(parseHelpMessage(message(envelope({ type: "open-link", href: 5 })), frame, ORIGIN)).toBeNull();
  });
});

describe("help links", () => {
  it("opens links on the help origin only", () => {
    expect(allowedHelpLink(`${ORIGIN}/docs/projects`, ORIGIN)?.href).toBe(`${ORIGIN}/docs/projects`);
    expect(allowedHelpLink("/docs/projects", ORIGIN)?.href).toBe(`${ORIGIN}/docs/projects`);
  });

  it("refuses another origin and anything that is not http(s)", () => {
    expect(allowedHelpLink("https://evil.example.test/x", ORIGIN)).toBeNull();
    expect(allowedHelpLink("//evil.example.test/x", ORIGIN)).toBeNull();
    expect(allowedHelpLink(`${ORIGIN}.evil.test/x`, ORIGIN)).toBeNull();
    expect(allowedHelpLink("javascript:alert(1)", ORIGIN)).toBeNull();
    expect(allowedHelpLink("data:text/html,hi", ORIGIN)).toBeNull();
  });
});

describe("help origin and frame address", () => {
  it("takes the origin from the configured URL", () => {
    expect(helpOrigin("https://help.example.test/")).toBe(ORIGIN);
    expect(helpOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(helpOrigin("")).toBeNull();
    expect(helpOrigin(undefined)).toBeNull();
    expect(helpOrigin("javascript:alert(1)")).toBeNull();
  });

  it("builds the embed address with version and theme", () => {
    expect(helpFrameSrc(ORIGIN, "dark")).toBe(`${ORIGIN}/embed/help?v=1&theme=dark`);
  });
});

describe("help panel size", () => {
  it("is 392px wide and at most 640px tall on a large screen", () => {
    expect(helpPanelLayout({ width: 1440, height: 900 }, null)).toMatchObject({ mode: "floating", width: 392, height: 640, right: 16, bottom: 16 });
  });

  it("is limited by the viewport height minus 32px", () => {
    expect(helpPanelLayout({ width: 1280, height: 500 }, null).height).toBe(468);
  });

  it("follows the height the frame asks for, clamped", () => {
    expect(helpPanelLayout({ width: 1440, height: 900 }, 300).height).toBe(300);
    expect(helpPanelLayout({ width: 1440, height: 900 }, 5000).height).toBe(640);
    expect(clampHelpHeight(10, 900)).toBe(120);
  });

  it("fills the viewport minus an 8px inset under 480px wide", () => {
    expect(helpPanelLayout({ width: 390, height: 844 }, 300)).toMatchObject({ mode: "full", right: 8, bottom: 8, width: null, height: null });
    expect(helpPanelLayout({ width: 479, height: 800 }, null).mode).toBe("full");
    expect(helpPanelLayout({ width: 480, height: 800 }, null).mode).toBe("floating");
  });

  it("clears the bottom navigation below 1024px wide", () => {
    expect(helpPanelLayout({ width: 768, height: 1000 }, null)).toMatchObject({ bottom: 80, height: 640 });
    expect(helpPanelLayout({ width: 768, height: 600 }, null).height).toBe(504);
    expect(helpPanelLayout({ width: 1024, height: 1000 }, null).bottom).toBe(16);
  });
});

describe("messages to the frame", () => {
  it("sends the page as a path with no query string or fragment", () => {
    expect(helpPagePath({ pathname: "/projects/12" })).toBe("/projects/12");
    expect(helpPagePath({ pathname: "/budget?tab=1#x" })).toBe("/budget");
    expect(helpPagePath({ pathname: "" })).toBe("/");
  });

  it("builds init with only the fields that are present", () => {
    expect(buildInitMessage({ user: { email: "a@b.test" }, page: "/tasks", theme: "light" })).toEqual({
      source: "renovote-help", version: 1, type: "init", user: { email: "a@b.test" }, page: "/tasks", theme: "light",
    });
    expect(buildInitMessage({ user: null, page: "/", theme: "dark", view: "contact", draft: { subject: "S" }, token: "t" })).toEqual({
      source: "renovote-help", version: 1, type: "init", user: null, page: "/", theme: "dark", view: "contact", draft: { subject: "S" }, token: "t",
    });
  });

  it("builds open and theme messages", () => {
    expect(buildOpenMessage("contact", { body: "B" })).toEqual({ source: "renovote-help", version: 1, type: "open", view: "contact", draft: { body: "B" } });
    expect(buildOpenMessage()).toEqual({ source: "renovote-help", version: 1, type: "open" });
    expect(buildThemeMessage("dark")).toEqual({ source: "renovote-help", version: 1, type: "theme", theme: "dark" });
  });

  it("reads the rv-help-open detail, keeping only what the contract allows", () => {
    expect(parseHelpOpenDetail({ view: "contact", subject: "Hi", body: "Text", handled: false })).toEqual({ view: "contact", draft: { subject: "Hi", body: "Text" } });
    expect(parseHelpOpenDetail({ view: "home" })).toEqual({ view: "home" });
  });

  it("treats an rv-help-open request with no usable view as a contact request", () => {
    expect(parseHelpOpenDetail({ view: "settings", subject: 5 })).toEqual({ view: "contact" });
    expect(parseHelpOpenDetail({ subject: "Hi" })).toEqual({ view: "contact", draft: { subject: "Hi" } });
    expect(parseHelpOpenDetail(undefined)).toEqual({ view: "contact" });
  });
});

describe("help user name", () => {
  it("prefers the first and last name", () => {
    expect(helpUserName({ name: "Ada L", firstName: "Ada", lastName: "Lovelace" })).toBe("Ada Lovelace");
    expect(helpUserName({ name: "Ada L", firstName: "Ada", lastName: null })).toBe("Ada");
  });

  it("falls back to the name the person set", () => {
    expect(helpUserName({ name: " Ada L " })).toBe("Ada L");
  });

  it("omits the placeholder default and empty names", () => {
    expect(PLACEHOLDER_USER_NAME).toBe("User");
    expect(helpUserName({ name: "User" })).toBeUndefined();
    expect(helpUserName({ name: "User", firstName: "", lastName: "  " })).toBeUndefined();
    expect(helpUserName({ name: "" })).toBeUndefined();
    expect(helpUserName({})).toBeUndefined();
  });
});
