import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Images, Plus, ArrowLeftRight } from "lucide-react";
import type { Idea } from "@contracts/models";
import { useProject } from "@/contexts/ProjectContext";
import { AddIdeaDialog } from "@/components/AddIdeaDialog";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { BeforeAfter } from "@/components/BeforeAfter";

type Photo = { id: string; url: string; title: string; idea: Idea };

export default function JournalPage() {
  const { currentProject, isLoading } = useProject();
  if (isLoading)
    return (
      <div className="journal-page">
        <Skeleton className="h-80 w-full" />
      </div>
    );
  if (!currentProject)
    return (
      <div className="journal-page journal-welcome">
        <Images aria-hidden="true" />
        <h1>Your next chapter starts here.</h1>
        <p>
          Create a project, collect the inspiration, and follow the
          transformation.
        </p>
        <CreateProjectDialog />
      </div>
    );
  return (
    <ProjectJournal
      key={currentProject.id}
      projectId={currentProject.id}
      projectName={currentProject.name}
    />
  );
}

function ProjectJournal({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const {
    data: ideas = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Idea[]>({ queryKey: ["/api/projects", projectId, "ideas"] });
  const photos: Photo[] = ideas.flatMap((idea) =>
    (idea.imageUrls ?? []).map((url, i) => ({
      id: `${idea.id}:${i}`,
      url,
      title: `${idea.title} · ${i + 1}`,
      idea,
    })),
  );
  const [selected, setSelected] = useState<Photo | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const before = photos.find((photo) => photo.id === beforeId);
  const after = photos.find((photo) => photo.id === afterId);
  const hero = photos[0];
  return (
    <div className="journal-page">
      <div className="journal-heading">
        <div>
          <p className="eyebrow">A HOME IN THE MAKING</p>
          <h1>Your renovation, in pictures.</h1>
          <p>Small details. Big changes. All in one place.</p>
        </div>
        <AddIdeaDialog
          projectId={projectId}
          trigger={
            <Button data-testid="button-add-idea">
              <Plus data-icon="inline-start" /> Add an idea
            </Button>
          }
        />
      </div>
      {isError ? (
        <div role="alert">
          <p>We couldn’t load your project photos.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : isLoading ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <section className="journal-feature" aria-label="Project highlights">
          {hero ? (
            <button
              className="journal-cover"
              onClick={() => setSelected(hero)}
              aria-label={`View ${hero.title}`}
            >
              <img src={resolveAssetUrl(hero.url)} alt={hero.idea.title} />
              <div className="journal-cover-caption">
                <span>THE INSPIRATION</span>
                <h2>{projectName}</h2>
                <p>
                  {photos.length} photos collected{" "}
                  <ArrowUpRight aria-hidden="true" />
                </p>
              </div>
            </button>
          ) : (
            <div className="journal-cover journal-cover-empty">
              <Images aria-hidden="true" />
              <h2>Make room for possibility.</h2>
              <p>Add your first idea with a photo to start your journal.</p>
              <AddIdeaDialog projectId={projectId} />
            </div>
          )}
          <div className="journal-compare-teaser">
            <ArrowLeftRight aria-hidden="true" />
            <p className="eyebrow">SEE HOW FAR YOU’VE COME</p>
            <h2>
              From before.
              <br />
              To better.
            </h2>
            <p>
              Put two photos side by side in a single view. Slide between where
              you started and where you are now.
            </p>
            <Button
              variant="outline"
              disabled={photos.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              Compare photos <ArrowUpRight data-icon="inline-end" />
            </Button>
            {photos.length < 2 && (
              <small>Add at least two photos to compare.</small>
            )}
          </div>
        </section>
      )}
      <section aria-label="Photo collection">
        <div className="journal-section-heading">
          <div>
            <p className="eyebrow">THE DETAILS THAT MAKE IT YOURS</p>
            <h2>Your photo collection</h2>
          </div>
          <Link href="/ideas" className="journal-text-link">
            All ideas <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
        <div className="photo-grid">
          {photos.map((photo) => (
            <button
              key={photo.id}
              className="photo-tile"
              onClick={() => setSelected(photo)}
              aria-label={`View ${photo.title}`}
            >
              <img
                loading="lazy"
                src={resolveAssetUrl(photo.url)}
                alt={photo.idea.title}
              />
              <span>{photo.idea.title}</span>
              <small>
                {photo.idea.status === "completed"
                  ? "Completed"
                  : "Inspiration"}
              </small>
            </button>
          ))}
        </div>
        {!isLoading && !isError && photos.length === 0 && (
          <p className="text-muted-foreground">
            Your photos will appear here when you add images to an idea.
          </p>
        )}
      </section>
      <Link href="/overview" className="journal-summary-link">
        Looking for progress, phases, and costs?{" "}
        <span>
          Open project overview <ArrowUpRight aria-hidden="true" />
        </span>
      </Link>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="photo-dialog">
          <DialogHeader>
            <DialogTitle>{selected?.idea.title}</DialogTitle>
            <DialogDescription>
              {selected?.idea.description ||
                "A photo from your renovation collection."}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <img
              className="lightbox-image"
              src={resolveAssetUrl(selected.url)}
              alt={selected.idea.title}
            />
          )}
          <Button variant="outline" asChild>
            <Link href="/ideas">Manage ideas and photos</Link>
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="photo-dialog">
          <DialogHeader>
            <DialogTitle>Before & after</DialogTitle>
            <DialogDescription>
              Choose two photos of the same space. This comparison is just for
              this session.
            </DialogDescription>
          </DialogHeader>
          <div className="comparison-pickers">
            {(["before", "after"] as const).map((side) => (
              <div key={side}>
                <label htmlFor={`compare-${side}`}>
                  {side === "before" ? "Before photo" : "After photo"}
                </label>
                <Select
                  value={side === "before" ? beforeId : afterId}
                  onValueChange={side === "before" ? setBeforeId : setAfterId}
                >
                  <SelectTrigger id={`compare-${side}`}>
                    <SelectValue placeholder="Choose a photo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {photos
                        .filter(
                          (photo) =>
                            photo.id !==
                            (side === "before" ? afterId : beforeId),
                        )
                        .map((photo) => (
                          <SelectItem key={photo.id} value={photo.id}>
                            {photo.title}
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          {before && after ? (
            <BeforeAfter
              before={resolveAssetUrl(before.url)}
              after={resolveAssetUrl(after.url)}
              beforeAlt={before.title}
              afterAlt={after.title}
            />
          ) : (
            <p className="comparison-hint">
              Choose your before and after photos above to reveal the change.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
