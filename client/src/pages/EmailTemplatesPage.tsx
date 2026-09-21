import { useEffect, useRef, useState, type ElementType, type FocusEvent, type KeyboardEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { Eye, Mail, RotateCcw, Save } from "lucide-react";
import type { Project } from "@contracts/models";

interface EmailTemplateSummary {
  key: string;
  label: string;
  isCustomized: boolean;
  subject: string;
  heading: string;
  bodyText: string;
  ctaLabel: string;
  updatedAt: string | null;
}

interface EmailTemplateDraft {
  subject: string;
  heading: string;
  bodyText: string;
  ctaLabel: string;
}

function toDraft(template: EmailTemplateSummary): EmailTemplateDraft {
  return {
    subject: template.subject,
    heading: template.heading,
    bodyText: template.bodyText,
    ctaLabel: template.ctaLabel,
  };
}

/**
 * A native `contentEditable` field, used in place instead of a form input so
 * the "editor" is just the rendered email itself. Deliberately uncontrolled:
 * text is written into the DOM once (on mount, or when `value` changes for a
 * real external reason like a reset) and read back out on blur, rather than
 * re-rendering on every keystroke — a controlled contentEditable fights the
 * caret position and loses the cursor mid-type.
 */
function EditableField({
  value,
  onCommit,
  as: Tag = "div",
  className,
  testId,
  ariaLabel,
}: {
  value: string;
  onCommit: (next: string) => void;
  as?: ElementType;
  className?: string;
  testId?: string;
  ariaLabel: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const lastSynced = useRef<string | null>(null);

  useEffect(() => {
    if (ref.current && value !== lastSynced.current) {
      ref.current.innerText = value;
      lastSynced.current = value;
    }
  }, [value]);

  const handleBlur = (e: FocusEvent<HTMLElement>) => {
    const next = e.currentTarget.innerText.replace(/ /g, " ");
    lastSynced.current = next;
    onCommit(next);
  };

  // Some automation/embedded contexts don't route Cmd/Ctrl+A to a bare
  // contentEditable's native select-all binding, so handle it explicitly.
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      const range = document.createRange();
      range.selectNodeContents(e.currentTarget);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  };

  return (
    <Tag
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={ariaLabel}
      aria-multiline={Tag === "div"}
      data-testid={testId}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={cn(
        "cursor-text rounded-md outline-none transition-colors focus-visible:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary/30",
        className,
      )}
    />
  );
}

function TemplateEditor({ template }: { template: EmailTemplateSummary }) {
  const { toast } = useToast();
  const draftRef = useRef<EmailTemplateDraft>(toDraft(template));
  const [isDirty, setIsDirty] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);

  // A fresh save/reset replaces the "original" the fields compare against.
  useEffect(() => {
    draftRef.current = toDraft(template);
    setIsDirty(false);
  }, [template.key, template.subject, template.heading, template.bodyText, template.ctaLabel]);

  const commit = <K extends keyof EmailTemplateDraft>(field: K, next: string) => {
    draftRef.current = { ...draftRef.current, [field]: next };
    setIsDirty(
      draftRef.current.subject !== template.subject ||
        draftRef.current.heading !== template.heading ||
        draftRef.current.bodyText !== template.bodyText ||
        draftRef.current.ctaLabel !== template.ctaLabel,
    );
  };

  const saveMutation = useMutation({
    mutationFn: async () => apiRequest("PUT", `/api/email-templates/${template.key}`, draftRef.current),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-templates"] });
      toast({ title: "Template saved", description: `${template.label} has been updated.` });
    },
    onError: (error: any) => {
      toast({ title: "Failed to save template", description: error.message, variant: "destructive" });
    },
  });

  const resetMutation = useMutation({
    mutationFn: async () => apiRequest("DELETE", `/api/email-templates/${template.key}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-templates"] });
      toast({ title: "Reset to default", description: `${template.label} now uses the built-in copy.` });
    },
    onError: (error: any) => {
      toast({ title: "Failed to reset template", description: error.message, variant: "destructive" });
    },
  });

  const openPreview = () => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    const params = new URLSearchParams({ variant: "current", ...draftRef.current });
    apiRequest("GET", `/api/email-templates/${template.key}/preview?${params.toString()}`)
      .then((res) => res.text())
      .then(setPreviewHtml)
      .catch(() => setPreviewHtml("<p>Failed to load preview.</p>"))
      .finally(() => setPreviewLoading(false));
  };

  return (
    <section
      className="overflow-hidden rounded-2xl border bg-card shadow-sm"
      data-testid={`card-email-template-${template.key}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <Mail className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">{template.label}</span>
          {template.isCustomized && (
            <Badge variant="secondary" data-testid={`badge-customized-${template.key}`}>
              Customized
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={openPreview} data-testid={`button-preview-${template.key}`}>
            <Eye className="mr-2 h-4 w-4" />
            Preview email
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => resetMutation.mutate()}
            disabled={resetMutation.isPending || (!template.isCustomized && !isDirty)}
            data-testid={`button-reset-${template.key}`}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            {resetMutation.isPending ? "Resetting..." : "Reset"}
          </Button>
          <Button
            size="sm"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || !isDirty}
            data-testid={`button-save-${template.key}`}
          >
            <Save className="mr-2 h-4 w-4" />
            {saveMutation.isPending ? "Saving..." : "Save"}
          </Button>
        </div>
      </header>

      {/* The editing surface below mirrors the real email's layout and brand
          styling — click any text to edit it in place. */}
      <div className="bg-[#f0ede4] px-6 py-8 sm:px-10">
        <div className="mx-auto max-w-[560px]">
          <div className="mb-4 flex items-center gap-2 px-1">
            <span className="text-xs font-medium uppercase tracking-wide text-[#6b7668]">Subject</span>
            <EditableField
              value={template.subject}
              onCommit={(next) => commit("subject", next)}
              as="span"
              ariaLabel="Email subject"
              testId={`edit-subject-${template.key}`}
              className="min-w-[4ch] flex-1 px-1.5 py-0.5 text-sm font-medium text-[#1a231f]"
            />
          </div>

          <div className="rounded-2xl border border-[#e7e2d6] bg-white p-8 shadow-[0_1px_2px_rgba(26,35,31,0.04),0_8px_24px_rgba(26,35,31,0.05)] sm:p-11">
            <span className="mb-5 inline-block rounded-md bg-[#eaf0ed] px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-[#2f5148]">
              {template.key === "welcomeUser" && "🎉 Welcome"}
              {template.key === "passwordReset" && "🔒 Password reset"}
              {template.key === "projectInvitation" && "🤝 Project invitation"}
            </span>

            <EditableField
              value={template.heading}
              onCommit={(next) => commit("heading", next)}
              as="h2"
              ariaLabel="Email heading"
              testId={`edit-heading-${template.key}`}
              className="-mx-1 mb-4 px-1 py-0.5 text-[26px] font-bold leading-tight tracking-tight text-[#1a231f]"
            />

            <EditableField
              value={template.bodyText}
              onCommit={(next) => commit("bodyText", next)}
              as="div"
              ariaLabel="Email body"
              testId={`edit-body-${template.key}`}
              className="-mx-1 whitespace-pre-wrap px-1 py-0.5 text-[15px] leading-relaxed text-[#1a231f]"
            />

            <div className="mt-8">
              <EditableField
                value={template.ctaLabel}
                onCommit={(next) => commit("ctaLabel", next)}
                as="span"
                ariaLabel="Button label"
                testId={`edit-cta-${template.key}`}
                className="inline-block min-w-[8ch] rounded-[9px] bg-[#2f5148] px-7 py-3 text-[15px] font-semibold text-white"
              />
            </div>
          </div>
          <p className="mt-4 text-center text-xs text-[#9aa39c]">
            Sent by RenoVote &middot; Cast your vote, shape the renovation
          </p>
        </div>
      </div>

      <p className="border-t px-5 py-2.5 text-xs text-muted-foreground">
        Click any text above to edit it. Placeholders like <code>{"{{userName}}"}</code> are filled in automatically
        when the email is sent.
      </p>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{template.label} — real email preview</DialogTitle>
          </DialogHeader>
          <div className="overflow-hidden rounded-lg border bg-muted/30">
            {previewLoading ? (
              <div className="flex h-[520px] items-center justify-center text-sm text-muted-foreground">
                Rendering...
              </div>
            ) : (
              <iframe
                title={`${template.label} real preview`}
                srcDoc={previewHtml}
                className="h-[520px] w-full bg-white"
                data-testid={`iframe-preview-${template.key}`}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default function EmailTemplatesPage() {
  const { user: currentUser, features } = useAuth();
  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });
  const isOwner = projects.some((p) => p.ownerId === currentUser?.id);

  // Gated at runtime (self-host, or commercial dev — not the commercial SaaS
  // in production; see useAuth's `features`). The API routes this page
  // depends on are gated the same way (server/routes.ts), so fail fast with
  // a clear message rather than a confusing load spinner.
  const { data, isLoading } = useQuery<{ templates: EmailTemplateSummary[] }>({
    queryKey: ["/api/email-templates"],
    enabled: isOwner && features.emailTemplates,
  });

  if (!features.emailTemplates) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <Mail className="h-10 w-10 text-muted-foreground" />
        <div>
          <h1 className="text-xl font-semibold">Not available</h1>
          <p className="text-muted-foreground">The email template editor isn't available on this deployment.</p>
        </div>
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <Mail className="h-10 w-10 text-muted-foreground" />
        <div>
          <h1 className="text-xl font-semibold">Owners only</h1>
          <p className="text-muted-foreground">Only a project owner can customize transactional emails.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6" data-testid="page-email-templates">
      <div>
        <h1 className="text-3xl font-bold">Email Templates</h1>
        <p className="text-muted-foreground">
          Click directly into the email below to edit it. Changes apply immediately to future sends.
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading templates...</div>
      ) : (
        <div className="flex flex-col gap-6">
          {data?.templates.map((template) => (
            <TemplateEditor key={template.key} template={template} />
          ))}
        </div>
      )}
    </div>
  );
}
