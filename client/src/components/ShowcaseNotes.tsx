import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ShowcaseNoteControls } from "@/components/ShowcaseNoteControls";
import type { ShowcaseNote } from "@contracts/showcase";

export const noteAnchorSelector = "[data-note-anchor], [data-showcase-section]";
export function noteAnchorId(element: HTMLElement) {
  return element.dataset.noteAnchor ?? `section:${element.dataset.showcaseSection}`;
}
const clamp = (value: number) => Math.max(0, Math.min(100, value));

function legacyCanvasPosition(note: ShowcaseNote, section: HTMLElement, surface: HTMLElement) {
  const sectionRect = section.getBoundingClientRect();
  const surfaceRect = surface.getBoundingClientRect();
  // Existing section notes retain their approximate spot when rendered on the
  // shared surface. Moving one saves it using the new canvas anchor.
  const width = Math.min(205, sectionRect.width);
  const height = 130;
  return {
    x: clamp((sectionRect.left - surfaceRect.left + (sectionRect.width - width) * note.x / 100) / Math.max(1, surfaceRect.width - width) * 100),
    y: clamp((sectionRect.top - surfaceRect.top + (sectionRect.height - height) * note.y / 100) / Math.max(1, surfaceRect.height - height) * 100),
  };
}

const DISCARD_DISTANCE = 350;

function discardProgress(origin: { x: number; y: number }, position: { x: number; y: number }, anchor: HTMLElement, note: HTMLElement | null) {
  const width = Math.max(1, anchor.clientWidth - (note?.offsetWidth ?? 205));
  const height = Math.max(1, anchor.clientHeight - (note?.offsetHeight ?? 130));
  const distance = Math.hypot((position.x - origin.x) / 100 * width, (position.y - origin.y) / 100 * height);
  return clamp((distance - 20) / (DISCARD_DISTANCE - 20) * 100) / 100;
}

let paperData: Promise<ArrayBuffer> | null = null;
let decodedPaper: Promise<AudioBuffer> | null = null;

function loadPaperData() {
  return paperData ??= fetch("/audio/paper-crumple.wav", { cache: "force-cache" }).then(response => {
    if (!response.ok) throw new Error("Paper sound unavailable");
    return response.arrayBuffer();
  }).catch(error => { paperData = null; throw error; });
}

function loadPaperSound(audio: AudioContext) {
  return decodedPaper ??= loadPaperData().then(data => audio.decodeAudioData(data.slice(0)))
    .catch(error => { decodedPaper = null; throw error; });
}

function playPaperCrumple(audio: AudioContext | null, finish = false, progress = 0) {
  if (!audio) return;
  void loadPaperSound(audio).then(buffer => {
    if (audio.state === "closed") return;
    const offset = finish ? .34 : .12 + progress * .62;
    const duration = finish ? 1.14 : .09;
    const at = audio.currentTime;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    if (finish) source.playbackRate.value = .68;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.linearRampToValueAtTime(finish ? .65 : .3, at + (finish ? .08 : .012));
    gain.gain.linearRampToValueAtTime(.0001, at + duration);
    source.connect(gain).connect(audio.destination);
    source.start(at, offset, finish ? .77 : duration);
    source.stop(at + duration);
  }).catch(() => { /* Audio is optional; the visual feedback still works. */ });
}

/** Portals live inside their attachment so CSS transforms, clipping and scrolling travel together. */
export function ShowcaseNotes({ notes, children, onChange, onSelect, selectedId, onDelete, onReattach, showPrivateBadge = false }: {
  notes: ShowcaseNote[]; children: ReactNode;
  showPrivateBadge?: boolean;
  onChange?: (note: ShowcaseNote) => void; onSelect?: (id: string | null) => void;
  selectedId?: string | null; onDelete?: (id: string) => void; onReattach?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [anchors, setAnchors] = useState<Map<string, HTMLElement>>(new Map());
  // Kept above the portals so temporary moves survive carousel unmounts, but never a reload.
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [crumpling, setCrumpling] = useState<Set<string>>(() => new Set());
  const [discarded, setDiscarded] = useState<Set<string>>(() => new Set());
  const discardTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => discardTimers.current.forEach(clearTimeout), []);
  useEffect(() => { if (!onChange && notes.length) void loadPaperData().catch(() => {}); }, [onChange, notes.length]);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const update = () => {
      const next = new Map<string, HTMLElement>();
      node.querySelectorAll<HTMLElement>(noteAnchorSelector).forEach(element => {
        // Only establish a containing block for static targets. Preserve absolute/sticky
        // positioning used by animated galleries and timeline elements.
        if (getComputedStyle(element).position === "static") element.style.position = "relative";
        if (!next.has(noteAnchorId(element))) next.set(noteAnchorId(element), element);
      });
      setAnchors(previous => previous.size === next.size && [...next].every(([id, element]) => previous.get(id) === element) ? previous : next);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-note-anchor", "data-showcase-section"] });
    return () => observer.disconnect();
  }, []);
  return <div ref={root} className="showcase-notes-surface">
    {children}
    {notes.map(note => {
      if (discarded.has(note.id)) return null;
      const section = note.anchor.startsWith("section:") ? anchors.get(note.anchor) : null;
      const anchor = section ? root.current : note.anchor === "canvas:showcase" ? root.current : anchors.get(note.anchor);
      const canvasPosition = section && root.current ? legacyCanvasPosition(note, section, root.current) : null;
      return anchor ? createPortal(<StickyNote
        note={{ ...note, ...canvasPosition, ...(!onChange ? positions[note.id] : {}) }} anchor={anchor} surface={root.current!}
        origin={canvasPosition ?? { x: note.x, y: note.y }}
        crumpling={crumpling.has(note.id)}
        onSelect={() => onSelect?.(note.id)}
        selected={selectedId === note.id}
        showPrivateBadge={showPrivateBadge}
        onDismiss={() => onSelect?.(null)}
        onChange={onChange}
        onDelete={() => onDelete?.(note.id)}
        onReattach={onReattach}
        onMove={(position) => {
          if (onChange) onChange({ ...note, anchor: section ? "canvas:showcase" : note.anchor, ...position });
          else setPositions(previous => ({ ...previous, [note.id]: position }));
        }}
        onDiscard={(audio) => {
          if (onChange || crumpling.has(note.id)) return;
          playPaperCrumple(audio, true);
          setCrumpling(previous => new Set(previous).add(note.id));
          discardTimers.current.push(setTimeout(() => setDiscarded(previous => new Set(previous).add(note.id)), 1280));
        }}
      />, anchor, note.id) : null;
    })}
  </div>;
}

function StickyNote({ note, anchor, surface, origin, crumpling, onMove, onDiscard, onSelect, selected, showPrivateBadge, onDismiss, onChange, onDelete, onReattach }: {
  note: ShowcaseNote; anchor: HTMLElement; surface: HTMLElement; origin: { x: number; y: number }; crumpling: boolean;
  onMove: (position: { x: number; y: number }) => void; onDiscard: (audio: AudioContext | null) => void; onSelect: () => void;
  selected: boolean; showPrivateBadge: boolean; onDismiss: () => void; onChange?: (note: ShowcaseNote) => void; onDelete: () => void; onReattach?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; startX: number; startY: number } | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const lastRustle = useRef({ progress: 0, at: 0 });
  useEffect(() => () => { if (audio.current) void audio.current.close(); }, []);
  const progress = onChange ? 0 : discardProgress(origin, note, anchor, ref.current);
  const tossX = note.x >= origin.x ? 240 : -240;
  const nextPosition = (start: NonNullable<typeof drag.current>, clientX: number, clientY: number) => {
    const rect = anchor.getBoundingClientRect();
    return {
      x: clamp(start.startX + (clientX - start.x) / Math.max(1, rect.width - (ref.current?.offsetWidth ?? 0)) * 100),
      y: clamp(start.startY + (clientY - start.y) / Math.max(1, rect.height - (ref.current?.offsetHeight ?? 0)) * 100),
    };
  };
  return <div ref={ref} className="showcase-note" data-note-style={note.style} data-note-attachment={note.attachment ?? "pin"} data-note-font={note.font} data-note-size={note.size} data-note-crumpling={crumpling ? "true" : undefined} data-note-discarding={progress > 0 ? "true" : undefined}
    data-showcase-note={note.id} data-note-public={note.isPublic === false ? "false" : "true"}
    style={{ left: `${note.x}%`, top: `${note.y}%`, transform: `translate(-${note.x}%, -${note.y}%) rotate(${note.style === "rose" ? 2 : note.style === "sage" ? -3 : note.style === "paper" ? 1 : -2}deg)`,
      scale: `${1 - progress * .32} ${1 - progress * .4}`, rotate: `${progress * 12}deg`, opacity: 1 - progress * .25,
      filter: progress ? `grayscale(${progress * .35}) brightness(${1 - progress * .18})` : undefined,
      borderRadius: progress ? `${4 + progress * 28}px ${9 + progress * 23}px ${5 + progress * 27}px ${8 + progress * 24}px` : undefined,
      ["--discard-progress" as string]: progress,
      ["--toss-mid-x" as string]: `${tossX * .3}px`,
      ["--toss-crest-x" as string]: `${tossX * .7}px`,
      ["--toss-end-x" as string]: `${tossX}px` } as React.CSSProperties}
    onClick={event => { event.preventDefault(); event.stopPropagation(); onSelect(); }}
    onPointerDown={event => event.stopPropagation()}
  >
    <div role="button" tabIndex={0} className="showcase-note-grip" aria-label="Move note" title="Drag to move, or use arrow keys"
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, startX: note.x, startY: note.y };
        lastRustle.current = { progress, at: 0 };
        if (!onChange && !audio.current && window.AudioContext) {
          try { audio.current = new AudioContext(); void audio.current.resume().catch(() => {}); } catch { /* Silent browsers still get the animation. */ }
        }
        onSelect();
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.pointer !== event.pointerId) return;
        const next = nextPosition(start, event.clientX, event.clientY);
        if (!onChange) {
          const nextProgress = discardProgress(origin, next, anchor, ref.current);
          if (nextProgress < lastRustle.current.progress - .08) lastRustle.current.progress = nextProgress;
          if (nextProgress > lastRustle.current.progress + .06 && event.timeStamp - lastRustle.current.at > 70) {
            playPaperCrumple(audio.current, false, nextProgress);
            lastRustle.current = { progress: nextProgress, at: event.timeStamp };
          }
        }
        onMove(next);
      }}
      onPointerUp={event => {
        if (drag.current && !onChange) {
          const rect = surface.getBoundingClientRect();
          const margin = 64;
          const finalProgress = discardProgress(origin, nextPosition(drag.current, event.clientX, event.clientY), anchor, ref.current);
          if (finalProgress >= 1 || event.clientX < rect.left - margin || event.clientX > rect.right + margin || event.clientY < rect.top - margin || event.clientY > rect.bottom + margin) onDiscard(audio.current);
        }
        drag.current = null;
      }}
      onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onSelect(); return; }
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const step = event.shiftKey ? 10 : 2;
        const next = { x: clamp(note.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0)),
          y: clamp(note.y + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0)) };
        onMove(next);
        if (!onChange && discardProgress(origin, next, anchor, ref.current) >= 1) onDiscard(audio.current);
      }}
    ><span aria-hidden="true" className="note-attachment-art" data-note-attachment={note.attachment ?? "pin"} /></div>
    {showPrivateBadge && note.isPublic === false && <span className="showcase-note-private">Private</span>}
    {onChange ? <Popover open={selected} onOpenChange={open => open ? onSelect() : onDismiss()}>
      <PopoverTrigger asChild><div role="button" tabIndex={0} className="showcase-note-text" aria-label={`Edit note: ${note.text || "New note"}`} onClick={onSelect} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(); } }}>{note.text || "Write a note…"}</div></PopoverTrigger>
      <PopoverContent className="showcase-note-popover" side="bottom" align="start" onClick={event => event.stopPropagation()}>
        <ShowcaseNoteControls note={note} onChange={onChange} onDelete={onDelete} onReattach={() => onReattach?.()} />
      </PopoverContent>
    </Popover> : <p className="showcase-note-text">{note.text}</p>}
  </div>;
}
