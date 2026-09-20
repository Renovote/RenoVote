import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function InlineProjectField({ label, value, onSave, children, multiline = false, required = false, className = "", editExtras, inputType = "text" }: {
  label: string; value: string; onSave: (value: string) => Promise<unknown>; children: ReactNode;
  multiline?: boolean; required?: boolean; className?: string;
  editExtras?: ReactNode;
  inputType?: "text" | "date" | "number";
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cancel = () => { setEditing(false); setError(""); };
  const save = async () => {
    if (saving || (required && !draft.trim())) return;
    setSaving(true);
    setError("");
    try {
      if (draft !== value) await onSave(draft);
      setEditing(false);
    } catch {
      setError("Could not save. Try again.");
    } finally { setSaving(false); }
  };
  if (!editing) return <button type="button" className={`project-inline-value ${className}`} aria-label={`Change ${label.toLowerCase()}`} onClick={() => { setDraft(value); setError(""); setEditing(true); }}>{children}</button>;
  const props = {
    "aria-label": label, value: draft, autoFocus: true, disabled: saving,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(event.target.value),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); cancel(); }
      if (event.key === "Enter" && (!multiline || event.metaKey || event.ctrlKey)) { event.preventDefault(); void save(); }
    },
  };
  return <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
    {multiline
      ? <Textarea {...props} rows={2} className="min-h-0 px-2 py-1.5 text-sm" />
      : <Input {...props} type={inputType} className="h-8 px-2 py-1 text-sm" />}
    {editExtras}
    <div className="flex gap-1.5"><Button type="button" size="sm" className="h-7 px-2.5 text-xs" disabled={saving || (required && !draft.trim())} onClick={() => void save()}>Save</Button><Button type="button" size="sm" variant="ghost" className="h-7 px-2.5 text-xs" disabled={saving} onClick={cancel}>Cancel</Button></div>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
