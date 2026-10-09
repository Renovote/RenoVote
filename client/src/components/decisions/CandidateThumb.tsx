import { ImageOff } from "lucide-react";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { isVideoUrl } from "@contracts/media";
import { cn } from "@/lib/utils";

interface CandidateThumbProps {
  imageUrls: string[] | null | undefined;
  title: string;
  className?: string;
}

/** The first photo of an idea, or a quiet placeholder when it has none (or only a video). */
export function CandidateThumb({ imageUrls, title, className }: CandidateThumbProps) {
  const photo = (imageUrls ?? []).find((url) => !isVideoUrl(url));
  return photo ? (
    <img src={resolveAssetUrl(photo)} alt={title} loading="lazy" className={cn("h-full w-full object-cover", className)} />
  ) : (
    <div className={cn("flex h-full w-full items-center justify-center bg-muted text-muted-foreground", className)} role="img" aria-label={`${title} has no photo`}>
      <ImageOff className="h-6 w-6" aria-hidden="true" />
    </div>
  );
}
