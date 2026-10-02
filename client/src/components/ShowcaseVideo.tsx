import { createContext, lazy, Suspense, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { Video, Play, Pause } from "lucide-react";
import { showcaseVideoSchema, type ShowcaseVideo } from "@contracts/showcase-video";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { isVideoUrl } from "@contracts/media";

const Player = lazy(() => import("react-player"));
export const ShowcaseVideoContext = createContext<{
  videos: Record<string, ShowcaseVideo | null>;
  projectId?: string;
  onChange?: (anchor: string, video: ShowcaseVideo | null) => void;
  onUploaded?: (url: string) => void;
}>({ videos: {} });

function VideoEditor({ anchor, video }: { anchor: string; video?: ShowcaseVideo | null }) {
  const { projectId, onChange, onUploaded } = useContext(ShowcaseVideoContext);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(video?.url ?? "");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const id = useId();
  const apply = (source: string) => {
    const result = showcaseVideoSchema.safeParse({ ...video, url: source });
    if (!result.success) { setError(result.error.issues[0].message); return; }
    onChange?.(anchor, result.data); setError(""); setOpen(false);
  };
  return <Popover open={open} onOpenChange={next => { setOpen(next); if (next) { setUrl(video?.url ?? ""); setError(""); } }}>
    <PopoverTrigger asChild><Button size="sm" variant="secondary"><Video data-icon="inline-start" />{video ? "Edit video" : "Use video"}</Button></PopoverTrigger>
    <PopoverContent className="w-80 max-h-[min(80vh,var(--radix-popover-content-available-height))] overflow-y-auto" collisionPadding={16} onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
      <FieldGroup>
        <Field data-invalid={!!error}><FieldLabel htmlFor={`${id}-url`}>YouTube or Vimeo link</FieldLabel><Input id={`${id}-url`} value={url} onChange={event => setUrl(event.target.value)} aria-invalid={!!error} placeholder="https://www.youtube.com/watch?v=…" /><Button disabled={uploading || !url.trim()} onClick={() => apply(url)}>Use link</Button></Field>
        <Field><FieldLabel htmlFor={`${id}-upload`}>Or upload a video</FieldLabel><Input id={`${id}-upload`} type="file" accept="video/mp4,video/webm" disabled={uploading} onChange={async event => {
          const file = event.target.files?.[0]; event.target.value = "";
          if (!file) return;
          if (file.size > 100 * 1024 * 1024) { setError("Choose a video under 100 MB."); return; }
          setUploading(true); setError("");
          try {
            const body = new FormData(); body.append("video", file);
            const response = await fetch(`/api/projects/${projectId}/videos`, { method: "POST", body, credentials: "include" });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message ?? "Upload failed");
            onUploaded?.(result.url); apply(result.url);
          } catch (error) { setError(error instanceof Error ? error.message : "Upload failed"); }
          finally { setUploading(false); }
        }} /><FieldDescription>{uploading ? "Uploading…" : "MP4 or WebM, up to 100 MB. Uploads count toward storage. Browser-compatible encoding required."}</FieldDescription></Field>
        {video && ([['autoplay', 'Autoplay (muted)'], ['muted', 'Mute'], ['loop', 'Loop'], ['controls', 'Show controls']] as const).map(([key, label]) => <Field orientation="horizontal" key={key}><FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel><Switch id={`${id}-${key}`} checked={video[key]} disabled={key === "muted" && video.autoplay} onCheckedChange={checked => onChange?.(anchor, { ...video, [key]: checked, ...(key === "autoplay" && checked ? { muted: true } : {}) })} /></Field>)}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {video && <Button variant="outline" onClick={() => { onChange?.(anchor, null); setOpen(false); }}>Restore picture</Button>}
      </FieldGroup>
    </PopoverContent>
  </Popover>;
}

export function ShowcaseVideoSurface({ anchor, children, sourceUrl }: { anchor: string; children: ReactNode; sourceUrl?: string | null }) {
  const { videos, onChange } = useContext(ShowcaseVideoContext);
  const video = videos[anchor] ?? (sourceUrl && isVideoUrl(sourceUrl) ? { url: sourceUrl, autoplay: false, muted: true, loop: false, controls: true } : null);
  const [failed, setFailed] = useState<string | null>(null);
  const [playing, setPlaying] = useState<boolean | undefined>(undefined);
  useEffect(() => { setPlaying(undefined); setFailed(null); }, [video?.url]);
  const youtubeId = video?.url.match(/^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/)?.[1];
  const preview = youtubeId && (!video?.autoplay || !!onChange) ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : false;
  if (!video && !onChange) return <>{children}</>;
  return <div className="relative size-full" onClick={event => { if (video) event.stopPropagation(); }}>
    {video ? <div className={anchor === "section:hero" ? "mt-16 aspect-video w-full bg-background" : "size-full bg-background"}>
      {failed === video.url ? <p role="alert" className="p-4 text-muted-foreground">This video could not be played. Try another link or a browser-compatible MP4/WebM file.</p> : <Suspense fallback={<p className="p-4 text-muted-foreground">Loading video…</p>}><Player key={video.url} src={resolveAssetUrl(video.url)} autoPlay={video.autoplay && !onChange} playing={playing} light={preview} onClickPreview={() => setPlaying(true)} previewAriaLabel="Play video" muted={video.muted} loop={video.loop} controls={video.controls || !!onChange} playsInline preload="metadata" width="100%" height="100%" fallback={<p className="p-4 text-muted-foreground">Loading video…</p>} onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(video.url)} /></Suspense>}
      {!video.controls && !onChange && failed !== video.url && <Button className="absolute bottom-3 left-3" variant="secondary" size="icon" aria-label={playing ? "Pause video" : "Play video"} onClick={() => setPlaying(!playing)}>{playing ? <Pause /> : <Play />}</Button>}
    </div> : children}
    {onChange && <div className="absolute bottom-3 right-3" onClick={event => event.stopPropagation()}><VideoEditor anchor={anchor} video={video} /></div>}
  </div>;
}
