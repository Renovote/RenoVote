import { EmailBodyText, EmailLayout, fillTokens, paragraphsFromText, renderEmailTemplate, type RenderedEmailTemplate } from "./base";
import type { EmailTemplateContent, EmailTemplateContentOverride } from "./types";

export interface ProjectInvitationTemplateData {
  projectName: string;
  inviterName: string;
  role: string;
  acceptUrl: string;
}

export const projectInvitationDefaults: EmailTemplateContent = {
  subject: "You're invited to collaborate on {{projectName}}",
  heading: "Join {{projectName}}",
  bodyText:
    "{{inviterName}} invited you to collaborate on {{projectName}} as a {{role}}.\n\nAccept the invitation below to see phases, tasks, ideas, and the budget as it comes together.",
  ctaLabel: "Accept invitation",
};

export async function projectInvitationTemplate(
  data: ProjectInvitationTemplateData,
  override?: EmailTemplateContentOverride,
): Promise<RenderedEmailTemplate> {
  const tokens = {
    projectName: data.projectName,
    inviterName: data.inviterName,
    role: data.role,
  };
  const subject = fillTokens(override?.subject || projectInvitationDefaults.subject, tokens);
  const heading = fillTokens(override?.heading || projectInvitationDefaults.heading, tokens);
  const bodyText = fillTokens(override?.bodyText || projectInvitationDefaults.bodyText, tokens);
  const ctaLabel = override?.ctaLabel || projectInvitationDefaults.ctaLabel;
  const previewText = `${data.inviterName} invited you to join as ${data.role}.`;

  return renderEmailTemplate({
    subject,
    previewText,
    element: (
      <EmailLayout
        previewText={previewText}
        eyebrow="Project invitation"
        icon="🤝"
        heading={heading}
        cta={{ label: ctaLabel, url: data.acceptUrl }}
        footnoteText="This invitation link will expire in 7 days."
      >
        {paragraphsFromText(bodyText).map((paragraph, index) => (
          <EmailBodyText key={index}>{paragraph}</EmailBodyText>
        ))}
      </EmailLayout>
    ),
  });
}
