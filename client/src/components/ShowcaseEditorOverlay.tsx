import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import { showcaseCopySchema } from "@contracts/showcase";
import { StickyNote } from "lucide-react";
import type { ShowcaseNote } from "@contracts/showcase";
import { noteAnchorId } from "@/components/ShowcaseNotes";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import LandingPage from "@/pages/LandingPage";
import { PreviewModeContext } from "@/contexts/PreviewModeContext";
import type { Project } from "@contracts/models";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type ShowcaseDraft = { name: string; description: string; showcaseCopy: NonNullable<Project["showcaseCopy"]> };

export function ShowcaseEditorOverlay({ projectId, onDone }: { projectId: string; onDone?: () => void }) {
  const { data: features } = useShowcaseFeatures();
  const rootRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<ShowcaseDraft | null>(null);
  const initialDraft = useRef<ShowcaseDraft | null>(null);
  const uploadedVideos = useRef(new Set<string>());
  const editorMounted = useRef(true);
  const cleanupVideos = (urls: string[]) => {
    if (urls.length) void fetch(`/api/projects/${projectId}/videos/cleanup`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls }), keepalive: true }).catch(() => undefined);
  };
  useEffect(() => { editorMounted.current = true; return () => {
    editorMounted.current = false;
    const urls = [...uploadedVideos.current, ...Object.values(initialDraft.current?.showcaseCopy.videos ?? {}).flatMap(video => video?.url.startsWith("/assets/") ? [video.url] : [])];
    cleanupVideos(urls);
  }; }, [projectId]);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [placingNote, setPlacingNote] = useState(false);
  const [reattachingNoteId, setReattachingNoteId] = useState<string | null>(null);
  const notes = draft?.showcaseCopy.notes ?? [];
  const updateNotes = (next: ShowcaseNote[]) => setDraft(previous => previous ? { ...previous, showcaseCopy: { ...previous.showcaseCopy, notes: next } } : previous);
  const updateNote = (note: ShowcaseNote) => setDraft(previous => previous ? { ...previous, showcaseCopy: { ...previous.showcaseCopy, notes: (previous.showcaseCopy.notes ?? []).map(entry => entry.id === note.id ? note : entry) } } : previous);
  const attachNote = (anchor: string, x = 50, y = 20) => {
    const movingNote = notes.find(note => note.id === reattachingNoteId);
    if (movingNote) updateNote({ ...movingNote, anchor, x, y });
    else {
      if (notes.length >= 50) return;
      const note: ShowcaseNote = { id: crypto.randomUUID(), anchor, text: "", isPublic: false, style: "butter", attachment: "pin", font: "handwritten", size: "medium", x, y };
      updateNotes([...notes, note]);
      setSelectedNoteId(note.id);
    }
    setPlacingNote(false);
    setReattachingNoteId(null);
  };
  const updateStory = (anchor: string, text: string) => setDraft(previous => previous ? { ...previous, showcaseCopy: { ...previous.showcaseCopy, stories: { ...previous.showcaseCopy.stories, [anchor]: text } } } : previous);
  const { toast } = useToast();
  const { data: project } = useQuery<Project>({ queryKey: ["/api/projects", projectId] });
  useEffect(() => {
    if (project && !draft) {
      const initial = { name: project.name, description: project.description ?? "", showcaseCopy: project.showcaseCopy ?? {} };
      initialDraft.current = initial;
      setDraft(initial);
    }
  }, [project, draft]);
  const save = useMutation({
    mutationFn: () => {
      if (!draft || !initialDraft.current) throw new Error("Showcase is still loading");
      const initial = initialDraft.current;
      // The studio edits copy, stories and notes. Appearance belongs to settings;
      // send only changed fields so saving this draft cannot undo other edits.
      const copyChanges = Object.fromEntries(Object.entries(draft.showcaseCopy).filter(([key, value]) =>
        key !== "theme" && key !== "stories" && JSON.stringify(value) !== JSON.stringify(initial.showcaseCopy[key as keyof typeof initial.showcaseCopy]),
      ));
      const stories = Object.fromEntries(Object.entries(draft.showcaseCopy.stories ?? {}).filter(([anchor, text]) => text !== initial.showcaseCopy.stories?.[anchor]));
      if (Object.keys(stories).length) copyChanges.stories = stories;
      return apiRequest("PATCH", `/api/projects/${projectId}`, {
        ...(draft.name !== initial.name ? { name: draft.name } : {}),
        ...(draft.description !== initial.description ? { description: draft.description } : {}),
        ...(Object.keys(copyChanges).length ? { showcaseCopy: copyChanges } : {}),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ predicate: query => String(query.queryKey[0]).startsWith("/api/projects") });
      toast({ title: "Showcase saved" });
      onDone?.();
    },
    onError: () => toast({ title: "Could not save showcase", variant: "destructive" }),
  });
  const updateCopy = (field: string, value: string) => setDraft(previous => previous ? field === "heroTitle"
    ? { ...previous, name: value }
    : field === "heroDescription" ? { ...previous, description: value }
    : { ...previous, showcaseCopy: { ...previous.showcaseCopy, [field]: value } } : previous);
  const placeAt = (target: HTMLElement, clientX: number, clientY: number) => {
    const surface = rootRef.current?.querySelector<HTMLElement>(".showcase-notes-surface");
    if (!surface || !surface.contains(target)) return;
    const anchor = target.closest<HTMLElement>("[data-note-anchor]") ?? surface;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    attachNote(anchor === surface ? "canvas:showcase" : noteAnchorId(anchor), Math.max(0, Math.min(100, (clientX - rect.left) / Math.max(1, rect.width) * 100)), Math.max(0, Math.min(100, (clientY - rect.top) / Math.max(1, rect.height) * 100)));
  };
  return <PreviewModeContext.Provider value={{ inPreviewMode: true, embeddedPreview: true, showPrivateContent: true }}>
    <div ref={rootRef} className={`showcase-editor-overlay ${placingNote ? "is-placing-note" : ""}`}
      onContextMenu={event => {
        if (!features?.showcaseNotes || !draft || (event.target as HTMLElement).closest('[data-showcase-note], .showcase-edit-bar')) return;
        event.preventDefault();
        placeAt(event.target as HTMLElement, event.clientX, event.clientY);
      }}
      onClickCapture={event => {
        if (!placingNote || (event.target as HTMLElement).closest('.showcase-edit-bar, [data-showcase-note]')) return;
        event.preventDefault(); event.stopPropagation();
        placeAt(event.target as HTMLElement, event.clientX, event.clientY);
      }}>
      <LandingPage projectId={projectId} onStoryChange={updateStory} onCopyChange={updateCopy}
        onVideoUploaded={url => { uploadedVideos.current.add(url); if (!editorMounted.current) cleanupVideos([url]); }}
        onVideoChange={(anchor, video) => setDraft(previous => previous ? { ...previous, showcaseCopy: { ...previous.showcaseCopy, videos: { ...previous.showcaseCopy.videos, [anchor]: video } } } : previous)}
        notes={notes} onNoteChange={updateNote} selectedNoteId={selectedNoteId}
        onNoteSelect={setSelectedNoteId}
        onNoteDelete={id => { updateNotes(notes.filter(note => note.id !== id)); setSelectedNoteId(null); }}
        onNoteReattach={() => { setReattachingNoteId(selectedNoteId); setPlacingNote(true); setSelectedNoteId(null); }}
        editorOverrides={draft ? { heroTitle: draft.name, heroDescription: draft.description, ...draft.showcaseCopy } : undefined} />
      <aside className="showcase-edit-bar" aria-label="Showcase editor">
        <span className="showcase-edit-hint">Click text to edit{features?.showcaseNotes ? " · Right-click to add a note" : ""}</span>
        {features?.showcaseNotes && <Button size="sm" variant={placingNote ? "secondary" : "outline"} disabled={!draft || (!placingNote && notes.length >= 50)}
          onClick={() => { setPlacingNote(!placingNote); setReattachingNoteId(null); }}><StickyNote className="mr-1 h-4 w-4" />{placingNote ? "Cancel placement" : "Add note"}</Button>}
        <Button size="sm" disabled={!draft?.name.trim() || !showcaseCopySchema.safeParse(draft?.showcaseCopy).success || save.isPending} onClick={() => save.mutate()}>Save showcase</Button>
        <Button size="sm" variant="ghost" disabled={save.isPending} onClick={onDone}>Cancel</Button>
      </aside>
    </div>
  </PreviewModeContext.Provider>;
}
