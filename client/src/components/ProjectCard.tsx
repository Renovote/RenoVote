import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight, House } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { InlineProjectField } from "./InlineProjectField";
import { MediaDisplay } from "./MediaDisplay";
import { ProjectMediaControl } from "./ProjectMediaControl";
import { isVideoUrl } from "@contracts/media";

interface ProjectCardProps {
  project: {
    id: string; name: string; description?: string | null; imageUrl?: string | null; startingImageUrl?: string | null;
    highlights?: { key: string; label: string; value: string }[];
  };
  href: string;
  contextLabel?: string;
  testId?: string;
  onExplore?: () => void;
  children?: ReactNode;
  /** Rendered full-width beneath the image and story columns, breaking out of the 2-col layout. */
  fullWidthContent?: ReactNode;
  showAdminControls?: boolean;
  adminControls?: ReactNode;
  cornerActions?: ReactNode;
  onUpdate?: (changes: { name?: string; description?: string; featuredImageUrl?: string | null; startingImageUrl?: string | null }) => Promise<unknown>;
}

export function ProjectCard({ project, href, contextLabel, testId, onExplore, children, fullWidthContent, showAdminControls = false, adminControls, cornerActions, onUpdate }: ProjectCardProps) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const editable = showAdminControls && onUpdate;
  const visual = project.imageUrl && project.imageUrl !== failedImage
    ? isVideoUrl(project.imageUrl) ? <MediaDisplay url={project.imageUrl} alt={project.name} className="size-full" /> : <img src={resolveAssetUrl(project.imageUrl)} alt={project.name} loading="lazy" onError={() => setFailedImage(project.imageUrl ?? null)} />
    : <div className="public-address-placeholder"><House aria-hidden="true" /><span>A renovation story</span></div>;
  return (
    <div className="project-card-slot">
      <Card className={`public-address-card project-card relative ${editable ? "project-card-editing" : ""}`} data-testid={testId ?? `card-project-${project.id}`}>
        {showAdminControls && cornerActions && <div className="absolute right-3 top-3 z-10">{cornerActions}</div>}
        {editable ? <div className="public-address-visual project-editable-visual">
          {visual}
          <div className="project-image-edit flex flex-col gap-2"><ProjectMediaControl projectId={project.id} onSave={featuredImageUrl => onUpdate!({ featuredImageUrl })} /><InlineProjectField label="Starting photo URL" value={project.startingImageUrl ?? ""} onSave={startingImageUrl => onUpdate!({ startingImageUrl: startingImageUrl.trim() || null })}>Starting media{project.startingImageUrl ? " · Set" : " · Add"}</InlineProjectField></div>
        </div> : isVideoUrl(project.imageUrl) ? <div className="public-address-visual">{visual}</div> : <Link href={href} onClick={onExplore} className="public-address-visual" aria-label={`Explore ${project.name}`}>{visual}</Link>}
        <div className="public-address-story">
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                {contextLabel && <p className="eyebrow">{contextLabel}</p>}
                <CardTitle><h2 className="public-address-title">{editable
                  ? <InlineProjectField label="Project name" value={project.name} required onSave={name => onUpdate!({ name: name.trim() })}>{project.name}</InlineProjectField>
                  : <Link href={href} onClick={onExplore}>{project.name}</Link>}</h2></CardTitle>
              </div>
              {editable && (
                <Button asChild variant="ghost" size="icon" aria-label={`Explore ${project.name}`} className="shrink-0" data-testid={`button-explore-${project.id}`}>
                  <Link href={href} onClick={onExplore}><ArrowUpRight /></Link>
                </Button>
              )}
            </div>
            {editable ? <CardDescription><InlineProjectField label="Description" value={project.description ?? ""} multiline onSave={description => onUpdate!({ description })}>{project.description || "Add a description"}</InlineProjectField></CardDescription> : project.description && <CardDescription>{project.description}</CardDescription>}
            {showAdminControls && adminControls && <div className="flex flex-wrap items-center gap-2 pt-1" aria-label="Project settings">{adminControls}</div>}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {!!project.highlights?.length && <dl className="public-address-highlights">
              {project.highlights.map(highlight => <div key={highlight.key}><dt>{highlight.label}</dt><dd>{highlight.value}</dd></div>)}
            </dl>}
            {children}
          </CardContent>
          {!editable && <CardFooter><Button asChild><Link href={href} onClick={onExplore}>Explore project <ArrowRight data-icon="inline-end" /></Link></Button></CardFooter>}
        </div>
        {fullWidthContent && <div className="project-card-full-width empty:hidden">{fullWidthContent}</div>}
      </Card>
    </div>
  );
}
