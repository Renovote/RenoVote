import { useId, useState } from "react";
import { Link } from "lucide-react";
import { normalizeMediaUrl, isVideoUrl } from "@contracts/media";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function MediaLinkControl({ onAdd, disabled, label = "Add link" }: { onAdd: (url: string) => Promise<unknown>; disabled?: boolean; label?: string }) {
  const { data: features } = useShowcaseFeatures();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const id = useId();
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button type="button" variant="outline" size="sm" disabled={disabled}><Link data-icon="inline-start" />{label}</Button></PopoverTrigger><PopoverContent className="w-80" collisionPadding={16} onClick={event => event.stopPropagation()}>
    <FieldGroup><Field data-invalid={!!error}><FieldLabel htmlFor={id}>Image or video link</FieldLabel><Input id={id} value={value} onChange={event => setValue(event.target.value)} placeholder="https://…" aria-invalid={!!error} /><FieldDescription>Paste a direct image link, YouTube/Vimeo link, or MP4/WebM link.{!features?.showcaseVideo && " Videos require Plus or higher."}</FieldDescription></Field>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" disabled={saving || !value.trim()} onClick={async () => {
        setSaving(true); setError("");
        try {
          const url = normalizeMediaUrl(value);
          if (isVideoUrl(url) && !features?.showcaseVideo) throw new Error("Videos are included with Plus and higher plans.");
          await onAdd(url); setOpen(false); setValue("");
        } catch (error) { setError(error instanceof Error ? error.message : "Could not add link"); }
        finally { setSaving(false); }
      }}>{saving ? "Saving…" : "Use link"}</Button>
    </FieldGroup>
  </PopoverContent></Popover>;
}
