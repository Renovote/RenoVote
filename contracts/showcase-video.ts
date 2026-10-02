import { z } from "zod";

export function normalizeVideoUrl(value: string): string | null {
  if (/^\/assets\/showcase-videos\/[a-zA-Z0-9.-]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (/\.(mp4|webm)$/i.test(url.pathname)) return url.href;
    const host = url.hostname.replace(/^www\./, "");
    if (["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) {
      const id = host === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)$/)?.[1];
      return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
    }
    if (["vimeo.com", "player.vimeo.com"].includes(host)) {
      const match = url.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([a-zA-Z0-9]+))?$/);
      if (match) {
        const hash = match[2] ?? url.searchParams.get("h");
        return `https://vimeo.com/${match[1]}${hash && /^[a-zA-Z0-9]+$/.test(hash) ? `/${hash}` : ""}`;
      }
    }
  } catch { /* Invalid URL. */ }
  return null;
}

export const showcaseVideoSchema = z.object({
  url: z.string().max(2048).transform((value, context) => {
    const normalized = normalizeVideoUrl(value.trim());
    if (!normalized) { context.addIssue({ code: "custom", message: "Use a YouTube or Vimeo link, or upload an MP4/WebM video." }); return z.NEVER; }
    return normalized;
  }),
  autoplay: z.boolean().default(false),
  muted: z.boolean().default(true),
  loop: z.boolean().default(false),
  controls: z.boolean().default(true),
}).strict().refine(video => !video.autoplay || video.muted, "Autoplay requires muted playback.");
export const showcaseVideosSchema = z.record(z.string().regex(/^(section:hero|card:[a-zA-Z0-9_-]+)$/), showcaseVideoSchema.nullable());
export type ShowcaseVideo = z.infer<typeof showcaseVideoSchema>;
