import { prepareImageForUpload } from "@/lib/imageCompression";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Task, TaskPhoto } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { Button } from "@/components/ui/button";
import { InlineProjectField } from "./InlineProjectField";
import { InlineStatus } from "./InlineStatus";
import { Image, X } from "lucide-react";
import { MediaDisplay } from "./MediaDisplay";
import { MediaLinkControl } from "./MediaLinkControl";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";

const CAPTION_PREVIEW_LIMIT = 14;
const truncateCaption = (text: string) => text.length > CAPTION_PREVIEW_LIMIT ? `${text.slice(0, CAPTION_PREVIEW_LIMIT)}…` : text;

export function TaskMedia({ task }: { task: Task }) {
  const { data: features } = useShowcaseFeatures();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const { data: photos = [] } = useQuery<TaskPhoto[]>({ queryKey: ["/api/tasks", task.id, "photos"] });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["/api/tasks", task.id, "photos"] });
    await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "tasks"] });
    await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "task-photos"] });
    await queryClient.invalidateQueries({ queryKey: ["/api/projects", task.projectId, "changes-summary"] });
  };
  const upload = useMutation({
    mutationFn: async ({ files, featured }: { files: File[]; featured: boolean }) => {
      for (const file of files) {
        const body = new FormData();
        body.append("photo", await prepareImageForUpload(file));
        const response = await fetch(`/api/tasks/${task.id}/${featured ? "featured-photo" : "photos"}`, { method: "POST", credentials: "include", body });
        if (!response.ok) throw new Error((await response.json()).message ?? "Could not upload media. Try again.");
      }
    },
    onSettled: refresh,
  });
  const edit = useMutation({
    mutationFn: ({ photoId, changes, remove }: { photoId: string; changes?: Record<string, unknown>; remove?: boolean }) => apiRequest(remove ? "DELETE" : "PATCH", `/api/task-photos/${photoId}`, changes),
    onSuccess: refresh,
  });
  const addLink = async (url: string, featured: boolean) => {
    if (featured) await apiRequest("PATCH", `/api/tasks/${task.id}`, { featuredPhotoUrl: url });
    else {
      const body = new FormData(); body.append("photoUrl", url);
      const response = await fetch(`/api/tasks/${task.id}/photos`, { method: "POST", credentials: "include", body });
      if (!response.ok) throw new Error((await response.json()).message ?? "Could not add media");
    }
    await refresh();
  };
  const fileInput = (featured: boolean) => <input type="file" accept={features?.showcaseVideo ? "image/*,video/mp4,video/webm" : "image/*"} multiple={!featured} className="sr-only" aria-label={featured ? `Change main photo for ${task.name}` : `Upload photos for ${task.name}`} disabled={upload.isPending} onChange={event => {
    const files = Array.from(event.target.files ?? []);
    if (files.length) upload.mutate({ files, featured });
    event.target.value = "";
  }} />;
  return <div className="project-card-media">
    <div className="public-address-visual project-editable-visual">
      {(previewUrl ?? task.featuredPhotoUrl) ? <MediaDisplay url={(previewUrl ?? task.featuredPhotoUrl)!} alt={task.name} className="size-full" /> : <div className="public-address-placeholder"><Image aria-hidden="true" /><span>No task photo</span></div>}
      <div className="project-image-edit flex flex-wrap gap-2"><label className="cursor-pointer text-sm">{features?.showcaseVideo ? "Change main media" : "Change main photo"}{fileInput(true)}</label><MediaLinkControl label="Use link" onAdd={url => addLink(url, true)} /></div>
    </div>
    <section aria-label="Task photos" className="flex flex-col gap-3 border-t p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-muted-foreground">Media · {photos.length}</span><label className="cursor-pointer text-sm text-primary">{upload.isPending ? "Saving…" : features?.showcaseVideo ? "Upload photos or videos" : "Upload photos"}{fileInput(false)}</label><MediaLinkControl onAdd={url => addLink(url, false)} /></div>
      {!!photos.length && <div className="flex flex-wrap gap-3">{photos.map(photo => <div key={photo.id} className="flex w-24 min-w-0 flex-col gap-2">
        <div className="relative"><button type="button" aria-label={`Preview ${photo.caption || "task media"}`} onClick={() => setPreviewUrl(photo.photoUrl)}><MediaDisplay url={photo.photoUrl} alt={photo.caption || "Task media"} className="block h-16 w-24 rounded-md object-cover" thumbnail /></button><div className="absolute right-0 top-0"><Button type="button" size="icon" variant="secondary" className="size-6" aria-label="Remove task photo" disabled={edit.isPending} onClick={() => { if (confirm("Remove this task media?")) { setPreviewUrl(null); edit.mutate({ photoId: photo.id, remove: true }); } }}><X /></Button></div></div>
        <InlineProjectField label={`Caption for photo ${photo.id}`} value={photo.caption ?? ""} onSave={caption => edit.mutateAsync({ photoId: photo.id, changes: { caption } })}>{truncateCaption(photo.caption || "Add caption")}</InlineProjectField>
        <InlineStatus label={`Type for photo ${photo.id}`} value={photo.photoType || "none"} onChange={photoType => edit.mutate({ photoId: photo.id, changes: { photoType: photoType === "none" ? null : photoType } })} options={[{ value: "none", label: "Unclassified" }, { value: "before", label: "Before" }, { value: "after", label: "After" }]} />
      </div>)}</div>}
      {previewUrl && <Button variant="ghost" size="sm" onClick={() => setPreviewUrl(null)}>Back to main media</Button>}
      {(upload.isError || edit.isError) && <p role="alert" className="text-sm text-destructive">{upload.error?.message ?? edit.error?.message ?? "Could not save media. Try again."}</p>}
    </section>
  </div>;
}
