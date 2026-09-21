import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Mail, RotateCcw, Save } from "lucide-react";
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

function TemplateEditor({ template }: { template: EmailTemplateSummary }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<EmailTemplateDraft>(() => toDraft(template));
  const [previewParams, setPreviewParams] = useState<EmailTemplateDraft>(() => toDraft(template));

  // Reset local edits whenever the server copy changes underneath us (save/reset).
  useEffect(() => {
    setDraft(toDraft(template));
    setPreviewParams(toDraft(template));
  }, [template.key, template.subject, template.heading, template.bodyText, template.ctaLabel]);

  // Debounce the live preview so it doesn't refetch on every keystroke.
  useEffect(() => {
    const timeout = setTimeout(() => setPreviewParams(draft), 400);
    return () => clearTimeout(timeout);
  }, [draft]);

  const [previewHtml, setPreviewHtml] = useState("");

  // Fetched (rather than used as a bare iframe `src`) so it goes through the
  // same authenticated request path — and the test-mode fetch mock — as
  // every other API call, instead of a raw cross-context navigation.
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      variant: "current",
      subject: previewParams.subject,
      heading: previewParams.heading,
      bodyText: previewParams.bodyText,
      ctaLabel: previewParams.ctaLabel,
    });
    apiRequest("GET", `/api/email-templates/${template.key}/preview?${params.toString()}`)
      .then((res) => res.text())
      .then((html) => {
        if (!cancelled) setPreviewHtml(html);
      })
      .catch(() => {
        if (!cancelled) setPreviewHtml("<p>Failed to load preview.</p>");
      });
    return () => {
      cancelled = true;
    };
  }, [template.key, previewParams]);

  const saveMutation = useMutation({
    mutationFn: async (data: EmailTemplateDraft) => {
      return apiRequest("PUT", `/api/email-templates/${template.key}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-templates"] });
      toast({ title: "Template saved", description: `${template.label} has been updated.` });
    },
    onError: (error: any) => {
      toast({ title: "Failed to save template", description: error.message, variant: "destructive" });
    },
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("DELETE", `/api/email-templates/${template.key}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-templates"] });
      toast({ title: "Reset to default", description: `${template.label} now uses the built-in copy.` });
    },
    onError: (error: any) => {
      toast({ title: "Failed to reset template", description: error.message, variant: "destructive" });
    },
  });

  const hasUnsavedChanges =
    draft.subject !== template.subject ||
    draft.heading !== template.heading ||
    draft.bodyText !== template.bodyText ||
    draft.ctaLabel !== template.ctaLabel;

  return (
    <Card data-testid={`card-email-template-${template.key}`}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              {template.label}
            </CardTitle>
            <CardDescription>
              Placeholders like <code>{"{{userName}}"}</code> are filled in automatically when the email is sent.
            </CardDescription>
          </div>
          {template.isCustomized && (
            <Badge variant="secondary" data-testid={`badge-customized-${template.key}`}>
              Customized
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`subject-${template.key}`}>Subject</Label>
            <Input
              id={`subject-${template.key}`}
              value={draft.subject}
              onChange={(e) => setDraft((prev) => ({ ...prev, subject: e.target.value }))}
              data-testid={`input-subject-${template.key}`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`heading-${template.key}`}>Heading</Label>
            <Input
              id={`heading-${template.key}`}
              value={draft.heading}
              onChange={(e) => setDraft((prev) => ({ ...prev, heading: e.target.value }))}
              data-testid={`input-heading-${template.key}`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`body-${template.key}`}>Body</Label>
            <Textarea
              id={`body-${template.key}`}
              rows={5}
              value={draft.bodyText}
              onChange={(e) => setDraft((prev) => ({ ...prev, bodyText: e.target.value }))}
              data-testid={`textarea-body-${template.key}`}
            />
            <p className="text-xs text-muted-foreground">Leave a blank line between paragraphs.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`cta-${template.key}`}>Button label</Label>
            <Input
              id={`cta-${template.key}`}
              value={draft.ctaLabel}
              onChange={(e) => setDraft((prev) => ({ ...prev, ctaLabel: e.target.value }))}
              data-testid={`input-cta-${template.key}`}
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button
              onClick={() => saveMutation.mutate(draft)}
              disabled={saveMutation.isPending || !hasUnsavedChanges}
              data-testid={`button-save-${template.key}`}
            >
              <Save className="mr-2 h-4 w-4" />
              {saveMutation.isPending ? "Saving..." : "Save"}
            </Button>
            <Button
              variant="outline"
              onClick={() => resetMutation.mutate()}
              disabled={resetMutation.isPending || (!template.isCustomized && !hasUnsavedChanges)}
              data-testid={`button-reset-${template.key}`}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              {resetMutation.isPending ? "Resetting..." : "Reset to default"}
            </Button>
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border bg-muted/30">
          <iframe
            title={`${template.label} preview`}
            srcDoc={previewHtml}
            className="h-[520px] w-full bg-white"
            data-testid={`iframe-preview-${template.key}`}
          />
        </div>
      </CardContent>
    </Card>
  );
}

export default function EmailTemplatesPage() {
  const { user: currentUser } = useAuth();
  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });
  const isOwner = projects.some((p) => p.ownerId === currentUser?.id);

  const { data, isLoading } = useQuery<{ templates: EmailTemplateSummary[] }>({
    queryKey: ["/api/email-templates"],
    enabled: isOwner,
  });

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
          Customize the copy sent in RenoVote's transactional emails. Changes apply immediately to future sends.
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
