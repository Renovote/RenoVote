import type { ShowcaseNote } from "@contracts/showcase";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Switch } from "@/components/ui/switch";

export function ShowcaseNoteControls({ note, onChange, onDelete, onReattach }: {
  note: ShowcaseNote; onChange: (note: ShowcaseNote) => void; onDelete: () => void; onReattach: () => void;
}) {
  return <FieldGroup className="gap-4">
    <Field className="gap-2">
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor="showcase-note-public">Show on public showcase</FieldLabel>
        <Switch id="showcase-note-public" checked={note.isPublic !== false} onCheckedChange={checked => onChange({ ...note, isPublic: checked })} />
      </div>
      <p className="text-xs text-muted-foreground">Visitors can read this note after you publish. Off keeps it in your private preview.</p>
    </Field>
    <Field className="gap-2">
      <FieldLabel htmlFor="showcase-note-text">Note text</FieldLabel>
      <Textarea id="showcase-note-text" maxLength={1000} rows={3} value={note.text} placeholder="A little detail worth sharing…" onChange={event => onChange({ ...note, text: event.target.value })} />
    </Field>
    <Field className="gap-2">
      <FieldLabel>Paper</FieldLabel>
      <ToggleGroup size="sm" type="single" variant="outline" value={note.style} onValueChange={value => value && onChange({ ...note, style: value as ShowcaseNote["style"] })} aria-label="Note paper" className="flex-wrap justify-start">
        {(["butter", "rose", "sage", "paper"] as const).map(style => <ToggleGroupItem key={style} value={style} aria-label={style}><span className="note-paper-swatch" data-note-style={style} />{style[0].toUpperCase() + style.slice(1)}</ToggleGroupItem>)}
      </ToggleGroup>
    </Field>
    <Field className="gap-2">
      <FieldLabel>Attachment</FieldLabel>
      <ToggleGroup size="sm" type="single" variant="outline" value={note.attachment ?? "pin"} onValueChange={value => value && onChange({ ...note, attachment: value as ShowcaseNote["attachment"] })} aria-label="Note attachment" className="grid grid-cols-3 gap-2">
        {(["pin", "magnet", "tape"] as const).map(attachment => <ToggleGroupItem key={attachment} value={attachment} aria-label={attachment[0].toUpperCase() + attachment.slice(1)} className="note-attachment-choice">
          <span className="note-attachment-choice-paper"><span aria-hidden="true" className="note-attachment-art" data-note-attachment={attachment} /></span>
          <span>{attachment[0].toUpperCase() + attachment.slice(1)}</span>
        </ToggleGroupItem>)}
      </ToggleGroup>
    </Field>
    <Field className="gap-2">
      <FieldLabel>Font</FieldLabel>
      <ToggleGroup size="sm" type="single" variant="outline" value={note.font} onValueChange={value => value && onChange({ ...note, font: value as ShowcaseNote["font"] })} aria-label="Note font" className="flex-wrap justify-start">
        <ToggleGroupItem value="handwritten">Handwritten</ToggleGroupItem><ToggleGroupItem value="sans">Simple</ToggleGroupItem><ToggleGroupItem value="serif">Bookish</ToggleGroupItem>
      </ToggleGroup>
    </Field>
    <Field className="gap-2">
      <FieldLabel>Text size</FieldLabel>
      <ToggleGroup size="sm" type="single" variant="outline" value={note.size} onValueChange={value => value && onChange({ ...note, size: value as ShowcaseNote["size"] })} aria-label="Note text size" className="justify-start">
        <ToggleGroupItem value="small">Small</ToggleGroupItem><ToggleGroupItem value="medium">Medium</ToggleGroupItem><ToggleGroupItem value="large">Large</ToggleGroupItem>
      </ToggleGroup>
    </Field>
    <p className="text-xs text-muted-foreground">Drag the note’s grip or use its arrow keys to position it.</p>
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={onReattach}>Attach elsewhere</Button><Button variant="destructive" size="sm" onClick={onDelete}>Delete note</Button></div>
  </FieldGroup>;
}
