import { Video } from "lucide-react";
import { isVideoUrl } from "@contracts/media";
import { normalizeVideoUrl } from "@contracts/showcase-video";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { ShowcaseVideoContext, ShowcaseVideoSurface } from "./ShowcaseVideo";

export function MediaDisplay({ url, alt, className, thumbnail = false }: { url: string; alt: string; className?: string; thumbnail?: boolean }) {
  if (!isVideoUrl(url)) return <img src={resolveAssetUrl(url)} alt={alt} className={className} />;
  if (thumbnail) return <span className={className} role="img" aria-label={`${alt} (video)`}><Video className="size-full p-3 text-muted-foreground" /></span>;
  return <div className={className} aria-label={alt}><ShowcaseVideoContext.Provider value={{ videos: { media: { url: normalizeVideoUrl(url) ?? url, autoplay: false, muted: true, loop: false, controls: true } } }}><ShowcaseVideoSurface anchor="media">{null}</ShowcaseVideoSurface></ShowcaseVideoContext.Provider></div>;
}
