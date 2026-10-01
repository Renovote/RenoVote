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
      const anchor = anchors.get(note.anchor);
      return anchor ? createPortal(<StickyNote
        note={onChange ? note : { ...note, ...positions[note.id] }} anchor={anchor}
        onSelect={() => onSelect?.(note.id)}
        selected={selectedId === note.id}
        showPrivateBadge={showPrivateBadge}
        onDismiss={() => onSelect?.(null)}
        onChange={onChange}
        onDelete={() => onDelete?.(note.id)}
        onReattach={onReattach}
        onMove={(position) => {
          if (onChange) onChange({ ...note, ...position });
          else setPositions(previous => ({ ...previous, [note.id]: position }));
        }}
      />, anchor, note.id) : null;
    })}
  </div>;
}

function StickyNote({ note, anchor, onMove, onSelect, selected, showPrivateBadge, onDismiss, onChange, onDelete, onReattach }: {
  note: ShowcaseNote; anchor: HTMLElement;
  onMove: (position: { x: number; y: number }) => void; onSelect: () => void;
  selected: boolean; showPrivateBadge: boolean; onDismiss: () => void; onChange?: (note: ShowcaseNote) => void; onDelete: () => void; onReattach?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; startX: number; startY: number } | null>(null);
  return <div ref={ref} className="showcase-note" data-note-style={note.style} data-note-attachment={note.attachment ?? "pin"} data-note-font={note.font} data-note-size={note.size}
    data-showcase-note={note.id} data-note-public={note.isPublic === false ? "false" : "true"}
    style={{ left: `${note.x}%`, top: `${note.y}%`, transform: `translate(-${note.x}%, -${note.y}%) rotate(${note.style === "rose" ? 2 : note.style === "sage" ? -3 : note.style === "paper" ? 1 : -2}deg)` }}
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
        onSelect();
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.pointer !== event.pointerId) return;
        const rect = anchor.getBoundingClientRect();
        const bounds = ref.current?.getBoundingClientRect();
        onMove({ x: clamp(start.startX + (event.clientX - start.x) / Math.max(1, rect.width - (bounds?.width ?? 0)) * 100),
          y: clamp(start.startY + (event.clientY - start.y) / Math.max(1, rect.height - (bounds?.height ?? 0)) * 100) });
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onSelect(); return; }
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const step = event.shiftKey ? 10 : 2;
        onMove({ x: clamp(note.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0)),
          y: clamp(note.y + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0)) });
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
