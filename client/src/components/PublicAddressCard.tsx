import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, ChevronLeft, ChevronRight, House } from "lucide-react";
import type { PublicAddress } from "@contracts/public-addresses";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { resolveAssetUrl } from "@/lib/assetUrls";

export function PublicAddressCard({ address }: { address: PublicAddress }) {
  const [index, setIndex] = useState(0);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const project = address.projects[index % address.projects.length];
  if (!project) return null;
  const href = `/showcase/${encodeURIComponent(project.id)}`;
  const placeName = address.name ?? "Renovation property";
  const locality = [address.city, address.state, address.zipCode].filter(Boolean).join(", ");
  const location = [address.street, locality, address.country].filter(Boolean).join(" · ");
  return (
    <Card className="public-address-card" data-testid={`card-address-${address.id}`}>
      <Link href={href} className="public-address-visual" aria-label={`Explore ${project.name}`}>
        {project.imageUrl && project.imageUrl !== failedImage
          ? <img src={resolveAssetUrl(project.imageUrl)} alt={project.name} loading="lazy" onError={() => setFailedImage(project.imageUrl)} />
          : <div className="public-address-placeholder"><House aria-hidden="true" /><span>A renovation story</span></div>}
      </Link>
      <div className="public-address-story">
        <CardHeader>
          <p className="eyebrow">{placeName}{location ? ` · ${location}` : ""}</p>
          <CardTitle><h2 className="public-address-title"><Link href={href}>{project.name}</Link></h2></CardTitle>
          {project.description && <CardDescription>{project.description}</CardDescription>}
        </CardHeader>
        <CardContent>
          {project.highlights.length > 0 && <dl className="public-address-highlights">
            {project.highlights.map(highlight => <div key={highlight.key}>
              <dt>{highlight.label}</dt>
              <dd>{highlight.value}</dd>
            </div>)}
          </dl>}
          {address.projects.length > 1 && <div className="public-address-controls" aria-label="Projects at this address">
            <Button variant="outline" size="icon" aria-label="Previous project" onClick={() => setIndex((index + address.projects.length - 1) % address.projects.length)}><ChevronLeft /></Button>
            <span aria-live="polite">Project {index % address.projects.length + 1} of {address.projects.length}</span>
            <Button variant="outline" size="icon" aria-label="Next project" onClick={() => setIndex((index + 1) % address.projects.length)}><ChevronRight /></Button>
          </div>}
        </CardContent>
        <CardFooter><Button asChild><Link href={href}>Explore project <ArrowRight data-icon="inline-end" /></Link></Button></CardFooter>
      </div>
    </Card>
  );
}
