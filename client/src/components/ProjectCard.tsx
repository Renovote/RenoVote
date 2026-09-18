import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, House } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { InlineProjectField } from "./InlineProjectField";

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
  showAdminControls?: boolean;
  adminControls?: ReactNode;
  cornerActions?: ReactNode;
  onUpdate?: (changes: { name?: string; description?: string; featuredImageUrl?: string | null; startingImageUrl?: string | null }) => Promise<unknown>;
}

export function ProjectCard({ project, href, contextLabel, testId, onExplore, children, showAdminControls = false, adminControls, cornerActions, onUpdate }: ProjectCardProps) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const editable = showAdminControls && onUpdate;
  const visual = project.imageUrl && project.imageUrl !== failedImage
    ? <img src={resolveAssetUrl(project.imageUrl)} alt={project.name} loading="lazy" onError={() => setFailedImage(project.imageUrl ?? null)} />
    : <div className="public-address-placeholder"><House aria-hidden="true" /><span>A renovation story</span></div>;
  return (
    <div className="project-card-slot">
      <Card className="public-address-card project-card relative" data-testid={testId ?? `card-project-${project.id}`}>
        {showAdminControls && cornerActions && <div className="absolute right-3 top-3 z-10">{cornerActions}</div>}
        {editable ? <div className="public-address-visual project-editable-visual">
          {visual}
          <div className="project-image-edit"><InlineProjectField label="Featured image URL" value={project.imageUrl ?? ""} onSave={featuredImageUrl => onUpdate!({ featuredImageUrl: featuredImageUrl.trim() || null })} editExtras={<InlineProjectField label="Starting photo URL" value={project.startingImageUrl ?? ""} onSave={startingImageUrl => onUpdate!({ startingImageUrl: startingImageUrl.trim() || null })}>Starting photo{project.startingImageUrl ? " · Set" : " · Add"}</InlineProjectField>}>Change image</InlineProjectField></div>
        </div> : <Link href={href} onClick={onExplore} className="public-address-visual" aria-label={`Explore ${project.name}`}>{visual}</Link>}
        <div className="public-address-story">
          <CardHeader>
            {contextLabel && <p className="eyebrow">{contextLabel}</p>}
            <CardTitle><h2 className="public-address-title">{editable
              ? <InlineProjectField label="Project name" value={project.name} required onSave={name => onUpdate!({ name: name.trim() })}>{project.name}</InlineProjectField>
              : <Link href={href} onClick={onExplore}>{project.name}</Link>}</h2></CardTitle>
            {editable ? <CardDescription><InlineProjectField label="Description" value={project.description ?? ""} multiline onSave={description => onUpdate!({ description })}>{project.description || "Add a description"}</InlineProjectField></CardDescription> : project.description && <CardDescription>{project.description}</CardDescription>}
          </CardHeader>
          <CardContent>
            {!!project.highlights?.length && <dl className="public-address-highlights">
              {project.highlights.map(highlight => <div key={highlight.key}><dt>{highlight.label}</dt><dd>{highlight.value}</dd></div>)}
            </dl>}
            {children}
            {showAdminControls && adminControls && <div className="mt-4 flex flex-col gap-3" aria-label="Project settings">{adminControls}</div>}
          </CardContent>
          <CardFooter><Button asChild><Link href={href} onClick={onExplore}>Explore project <ArrowRight data-icon="inline-end" /></Link></Button></CardFooter>
        </div>
      </Card>
    </div>
  );
}
