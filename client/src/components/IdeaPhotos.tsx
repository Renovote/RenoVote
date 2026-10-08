import { prepareImagesForUpload } from "@/lib/imageCompression";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { queryClient } from "@/lib/queryClient";
import { X } from "lucide-react";
import { MediaDisplay } from "./MediaDisplay";
import { MediaLinkControl } from "./MediaLinkControl";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";

export function IdeaPhotos({ ideaId, projectId, urls }: { ideaId: string; projectId: string; urls: string[] }) {
  const { data: features } = useShowcaseFeatures();
  const update = useMutation({
    mutationFn: async ({ keep, files = [] }: { keep: string[]; files?: File[] }) => {
      if (keep.length + files.length > 5) throw new Error("Choose up to five photos or videos.");
      const body = new FormData();
      body.append("existingImageUrls", JSON.stringify(keep));
      (await prepareImagesForUpload(files)).forEach(file => body.append("images", file));
      const response = await fetch(`/api/ideas/${ideaId}`, { method: "PATCH", credentials: "include", body });
      if (!response.ok) throw new Error((await response.json()).message ?? "Could not save media. Try again.");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
    },
  });
  return <section aria-label="Idea photos" className="flex flex-col gap-3 border-t p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-muted-foreground">Media · {urls.length}/5</span>
      <label className="cursor-pointer text-sm text-primary">{update.isPending ? "Saving…" : features?.showcaseVideo ? "Upload photos or videos" : "Upload photos"}<input aria-label="Upload idea photos" type="file" accept={features?.showcaseVideo ? "image/*,video/mp4,video/webm" : "image/*"} multiple className="sr-only" disabled={update.isPending || urls.length >= 5} onChange={event => {
        const files = Array.from(event.target.files ?? []);
        if (files.length) update.mutate({ keep: urls, files });
        event.target.value = "";
      }} /></label>
      <MediaLinkControl disabled={update.isPending || urls.length >= 5} onAdd={url => update.mutateAsync({ keep: [...urls, url] })} />
    </div>
    {!!urls.length && <div className="flex flex-wrap gap-2">{urls.map((url, index) => <div key={`${url}-${index}`} className="relative">
      <button type="button" disabled={update.isPending || index === 0} aria-label={`Use photo ${index + 1} as main image`} onClick={() => update.mutate({ keep: [url, ...urls.filter((_, position) => position !== index)] })}><MediaDisplay url={url} alt={`Idea media ${index + 1}`} thumbnail className="block size-16 rounded-md object-cover" /></button>
      <div className="absolute right-0 top-0"><Button type="button" variant="secondary" size="icon" className="photo-remove size-6" aria-label={`Remove photo ${index + 1}`} disabled={update.isPending} onClick={() => update.mutate({ keep: urls.filter((_, position) => position !== index) })}><X /></Button></div>
    </div>)}</div>}
    {update.isError && <p role="alert" className="text-sm text-destructive">{update.error.message}</p>}
  </section>;
}
