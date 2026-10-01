import { createContext, useContext, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Project } from "@contracts/models";
import { storyTextSchema } from "@contracts/showcase";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { apiRequest, queryClient } from "@/lib/queryClient";

export const ShowcaseStoryContext = createContext<{
  stories: Record<string, string>;
  onChange?: (anchor: string, text: string) => void;
} | null>(null);

/** Optional editorial copy shared by workspace cards and the published showcase. */
export function ShowcaseStory({ anchor, projectId, editable = false, label = "Why we chose this" }: {
  anchor: string; projectId?: string; editable?: boolean; label?: string;
}) {
  const context = useContext(ShowcaseStoryContext);
  const { data: project } = useQuery<Project>({ queryKey: ["/api/projects", projectId], enabled: !context && !!projectId && editable });
  const text = (context?.stories ?? project?.showcaseCopy?.stories)?.[anchor] ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inputId = useId();
  const parsed = storyTextSchema.safeParse(draft);
  const canEdit = editable && Boolean(context?.onChange || projectId);
  if (!text.trim() && !canEdit) return null;
  const save = async () => {
    if (!parsed.success || saving) return;
    setSaving(true); setError("");
    try {
      if (context?.onChange) context.onChange(anchor, parsed.data);
      else {
        await apiRequest("PATCH", `/api/projects/${projectId}`, { showcaseCopy: { stories: { [anchor]: parsed.data } } });
        await queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      }
      setEditing(false);
    } catch { setError("Could not save your story. Try again."); }
    finally { setSaving(false); }
  };
  return <div className={`showcase-story ${!text.trim() && !editing ? "is-empty" : ""}`} data-story-anchor={anchor} onClick={event => event.stopPropagation()}>
    {editing ? <Field className="gap-2" data-invalid={!parsed.success || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Textarea id={inputId} aria-label="Story text" aria-describedby={`${inputId}-help`} aria-invalid={!parsed.success} rows={5} maxLength={2000} value={draft} disabled={saving} autoFocus
        placeholder="What inspired you? Share the little details behind this decision…"
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!saving) setEditing(false); }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void save(); }
        }} />
      <FieldDescription id={`${inputId}-help`}>One or two paragraphs · {draft.length}/2,000 characters. Leave empty to remove.</FieldDescription>
      {!parsed.success && <p role="alert" className="text-sm text-destructive">{parsed.error.issues[0].message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2"><Button size="sm" disabled={saving || !parsed.success} onClick={() => void save()}>Save story</Button><Button size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button></div>
    </Field> : <>
      {text.trim() && <><p className="showcase-story-label">{label}</p><div className="showcase-story-copy">{text.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></>}
      {canEdit && <Button variant="ghost" size="sm" disabled={!context && !project} onClick={() => { setDraft(text); setError(""); setEditing(true); }}>{text.trim() ? "Edit story" : "Tell the story"}</Button>}
    </>}
  </div>;
}
