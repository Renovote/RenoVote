import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { queryClient } from "@/lib/queryClient";
import { X } from "lucide-react";

export function IdeaPhotos({ ideaId, projectId, urls }: { ideaId: string; projectId: string; urls: string[] }) {
  const update = useMutation({
    mutationFn: async ({ keep, files = [] }: { keep: string[]; files?: File[] }) => {
      if (keep.length + files.length > 5) throw new Error("Choose up to five photos.");
      const body = new FormData();
      body.append("existingImageUrls", JSON.stringify(keep));
      files.forEach(file => body.append("images", file));
      const response = await fetch(`/api/ideas/${ideaId}`, { method: "PATCH", credentials: "include", body });
      if (!response.ok) throw new Error("Could not save photos. Try again.");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
    },
  });
  return <section aria-label="Idea photos" className="flex flex-col gap-3 border-t p-4">
    <div className="flex items-center justify-between gap-2"><span className="text-sm text-muted-foreground">Photos · {urls.length}/5</span>
      <label className="cursor-pointer text-sm text-primary">{update.isPending ? "Saving…" : "Upload photos"}<input aria-label="Upload idea photos" type="file" accept="image/*" multiple className="sr-only" disabled={update.isPending || urls.length >= 5} onChange={event => {
        const files = Array.from(event.target.files ?? []);
        if (files.length) update.mutate({ keep: urls, files });
        event.target.value = "";
      }} /></label>
    </div>
    {!!urls.length && <div className="flex flex-wrap gap-2">{urls.map((url, index) => <div key={`${url}-${index}`} className="relative">
      <button type="button" disabled={update.isPending || index === 0} aria-label={`Use photo ${index + 1} as main image`} onClick={() => update.mutate({ keep: [url, ...urls.filter((_, position) => position !== index)] })}><img src={resolveAssetUrl(url)} alt={`Idea photo ${index + 1}`} className="size-16 rounded-md object-cover" /></button>
      <div className="absolute right-0 top-0"><Button type="button" variant="secondary" size="icon" className="photo-remove size-6" aria-label={`Remove photo ${index + 1}`} disabled={update.isPending} onClick={() => update.mutate({ keep: urls.filter((_, position) => position !== index) })}><X /></Button></div>
    </div>)}</div>}
    {update.isError && <p role="alert" className="text-sm text-destructive">{update.error.message}</p>}
  </section>;
}
