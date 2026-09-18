import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PublicAddress } from "@contracts/public-addresses";
import { ProjectCard } from "./ProjectCard";
import { Button } from "@/components/ui/button";

export function PublicAddressCard({ address }: { address: PublicAddress }) {
  const [index, setIndex] = useState(0);
  const project = address.projects[index % address.projects.length];
  if (!project) return null;
  const href = `/showcase/${encodeURIComponent(project.id)}`;
  const placeName = address.name ?? "Renovation property";
  const locality = [address.city, address.state, address.zipCode].filter(Boolean).join(", ");
  const location = [address.street, locality, address.country].filter(Boolean).join(" · ");
  return (
    <ProjectCard project={project} href={href} contextLabel={`${placeName}${location ? ` · ${location}` : ""}`} testId={`card-address-${address.id}`}>
          {address.projects.length > 1 && <div className="public-address-controls" aria-label="Projects at this address">
            <Button variant="outline" size="icon" aria-label="Previous project" onClick={() => setIndex((index + address.projects.length - 1) % address.projects.length)}><ChevronLeft /></Button>
            <span aria-live="polite">Project {index % address.projects.length + 1} of {address.projects.length}</span>
            <Button variant="outline" size="icon" aria-label="Next project" onClick={() => setIndex((index + 1) % address.projects.length)}><ChevronRight /></Button>
          </div>}
    </ProjectCard>
  );
}
