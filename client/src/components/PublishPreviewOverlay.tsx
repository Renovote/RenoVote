import { ExternalLink } from "lucide-react";
import { Button } from "./ui/button";

interface PublishPreviewOverlayProps {
  projectId?: string;
}

export function PublishPreviewOverlay({ projectId }: PublishPreviewOverlayProps) {
  const showcaseUrl = projectId
    ? `/showcase/${encodeURIComponent(projectId)}?preview=1`
    : "/";

  return (
    <div className="relative h-full w-full overflow-hidden bg-background">
      <iframe
        src={showcaseUrl}
        title="Public showcase preview"
        className="h-full min-h-[720px] w-full border-0 bg-background"
        loading="eager"
      />
      {projectId && (
        <Button
          asChild
          size="sm"
          variant="outline"
          className="absolute right-4 top-4 z-10 bg-background/90 shadow-sm"
        >
          <a href={`/showcase/${encodeURIComponent(projectId)}`} target="_blank" rel="noreferrer">
            <ExternalLink className="mr-2 h-4 w-4" />
            Open public page
          </a>
        </Button>
      )}
    </div>
  );
}
