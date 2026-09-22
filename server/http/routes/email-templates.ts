import { Hono } from "hono";
import { storage } from "../../storage";
import {
  EMAIL_TEMPLATE_KEYS,
  emailTemplateDefaults,
  emailTemplateLabels,
  isEmailTemplateKey,
  renderSampleEmailTemplate,
  type EmailTemplateContentOverride,
} from "../../email/templates";
import { upsertEmailTemplateOverrideSchema } from "@database/schema";
import { requireAuth, type AuthVariables } from "../middleware/auth";

async function canManageEmailTemplates(userId: string): Promise<boolean> {
  const ownedProjects = await storage.getProjectsByOwnerId(userId);
  return ownedProjects.length > 0;
}

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

// In-app email template editor: lets a project owner customize the copy sent
// in transactional emails, with a live preview and a reset-to-default.
// Self-host only — server/http/app.ts only mounts this router when
// isSelfHost, never on commercial (dev build or not).
const emailTemplatesRoutes = new Hono<{ Variables: AuthVariables }>();

emailTemplatesRoutes.get("/api/email-templates", requireAuth, async (c) => {
  if (!(await canManageEmailTemplates(c.get("user")!.id))) {
    return c.json({ message: "Only a project owner can manage email templates" }, 403);
  }
  const overrides = await storage.getAllEmailTemplateOverrides();
  const overrideByKey = new Map(overrides.map((override) => [override.templateKey, override]));

  const templates = EMAIL_TEMPLATE_KEYS.map((key) => {
    const override = overrideByKey.get(key);
    const defaults = emailTemplateDefaults[key];
    return {
      key,
      label: emailTemplateLabels[key],
      defaults,
      isCustomized: Boolean(override),
      subject: override?.subject ?? defaults.subject,
      heading: override?.heading ?? defaults.heading,
      bodyText: override?.bodyText ?? defaults.bodyText,
      ctaLabel: override?.ctaLabel ?? defaults.ctaLabel,
      updatedAt: override?.updatedAt ?? null,
    };
  });

  return c.json({ templates });
});

emailTemplatesRoutes.get("/api/email-templates/:key/preview", requireAuth, async (c) => {
  if (!(await canManageEmailTemplates(c.get("user")!.id))) {
    return c.json({ message: "Only a project owner can manage email templates" }, 403);
  }
  const key = c.req.param("key");
  if (!isEmailTemplateKey(key)) {
    return c.json({ message: "Unknown template", available: EMAIL_TEMPLATE_KEYS }, 404);
  }

  const variant = c.req.query("variant") === "default" ? "default" : "current";
  let content: EmailTemplateContentOverride = null;
  if (variant === "current") {
    const draftSubject = c.req.query("subject");
    const draftHeading = c.req.query("heading");
    const draftBodyText = c.req.query("bodyText");
    const draftCtaLabel = c.req.query("ctaLabel");
    if (draftSubject || draftHeading || draftBodyText || draftCtaLabel) {
      content = { subject: draftSubject, heading: draftHeading, bodyText: draftBodyText, ctaLabel: draftCtaLabel };
    } else {
      const override = await storage.getEmailTemplateOverride(key);
      content = override ?? null;
    }
  }

  const rendered = await renderSampleEmailTemplate(key, content);
  return c.html(rendered.html);
});

emailTemplatesRoutes.put("/api/email-templates/:key", requireAuth, async (c) => {
  if (!(await canManageEmailTemplates(c.get("user")!.id))) {
    return c.json({ message: "Only a project owner can manage email templates" }, 403);
  }
  const key = c.req.param("key");
  if (!isEmailTemplateKey(key)) {
    return c.json({ message: "Unknown template", available: EMAIL_TEMPLATE_KEYS }, 404);
  }
  try {
    const body = await readJsonBody(c);
    const data = upsertEmailTemplateOverrideSchema.parse(body);
    const override = await storage.upsertEmailTemplateOverride(key, data, c.get("user")!.id);
    return c.json(override);
  } catch (error) {
    console.error("Error saving email template override:", error);
    return c.json({ message: "Failed to save email template" }, 400);
  }
});

emailTemplatesRoutes.delete("/api/email-templates/:key", requireAuth, async (c) => {
  if (!(await canManageEmailTemplates(c.get("user")!.id))) {
    return c.json({ message: "Only a project owner can manage email templates" }, 403);
  }
  const key = c.req.param("key");
  if (!isEmailTemplateKey(key)) {
    return c.json({ message: "Unknown template", available: EMAIL_TEMPLATE_KEYS }, 404);
  }
  await storage.deleteEmailTemplateOverride(key);
  return c.json({ success: true, defaults: emailTemplateDefaults[key] });
});

export default emailTemplatesRoutes;
