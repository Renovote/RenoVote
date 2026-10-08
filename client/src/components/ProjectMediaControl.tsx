import { prepareImageForUpload } from "@/lib/imageCompression";
import { useState } from "react";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import { MediaLinkControl } from "./MediaLinkControl";

export function ProjectMediaControl({ projectId, onSave, label = "Upload media" }: { projectId: string; onSave: (url: string) => Promise<unknown>; label?: string }) {
  const { data: features } = useShowcaseFeatures();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return <div className="flex flex-wrap items-center gap-2">
    <label className="cursor-pointer text-sm">{saving ? "Saving…" : label}<input className="sr-only" type="file" aria-label={label} accept={features?.showcaseVideo ? "image/*,video/mp4,video/webm" : "image/*"} disabled={saving} onChange={async event => {
      const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
      setSaving(true); setError("");
      try {
        const body = new FormData(); body.append("media", await prepareImageForUpload(file));
        const response = await fetch(`/api/projects/${projectId}/media`, { method: "POST", body, credentials: "include" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "Upload failed");
        await onSave(result.url);
      } catch (error) { setError(error instanceof Error ? error.message : "Could not save media"); }
      finally { setSaving(false); }
    }} /></label>
    <MediaLinkControl onAdd={onSave} disabled={saving} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
