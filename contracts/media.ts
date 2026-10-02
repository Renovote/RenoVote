import { normalizeVideoUrl } from "./showcase-video";

export function isVideoUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  return !!normalizeVideoUrl(value) || /\.(mp4|webm)(?:[?#]|$)/i.test(value);
}

/** Links are embedded in the browser, never fetched by the API. */
export function normalizeMediaUrl(value: string): string {
  const input = value.trim();
  const video = normalizeVideoUrl(input);
  if (video) return video;
  if (/^\/assets\/[a-zA-Z0-9/_.-]+$/.test(input) && !input.split("/").includes("..")) return input;
  const url = new URL(input);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error("Use an image or video URL beginning with https://.");
  return url.href;
}
