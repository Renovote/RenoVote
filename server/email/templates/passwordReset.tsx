import { EmailBodyText, EmailLayout, fillTokens, paragraphsFromText, renderEmailTemplate, type RenderedEmailTemplate } from "./base";
import type { EmailTemplateContent, EmailTemplateContentOverride } from "./types";

export interface PasswordResetTemplateData {
  userName: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export const passwordResetDefaults: EmailTemplateContent = {
  subject: "Reset your RenoVote password",
  heading: "Reset your password, {{userName}}",
  bodyText: "We received a request to reset your RenoVote password. Click the button below to choose a new one.",
  ctaLabel: "Reset password",
};

export async function passwordResetTemplate(
  data: PasswordResetTemplateData,
  override?: EmailTemplateContentOverride,
): Promise<RenderedEmailTemplate> {
  const tokens = { userName: data.userName };
  const subject = fillTokens(override?.subject || passwordResetDefaults.subject, tokens);
  const heading = fillTokens(override?.heading || passwordResetDefaults.heading, tokens);
  const bodyText = fillTokens(override?.bodyText || passwordResetDefaults.bodyText, tokens);
  const ctaLabel = override?.ctaLabel || passwordResetDefaults.ctaLabel;
  const previewText = "Use the link inside to choose a new password.";

  return renderEmailTemplate({
    subject,
    previewText,
    element: (
      <EmailLayout
        previewText={previewText}
        eyebrow="Password reset"
        icon="🔒"
        heading={heading}
        cta={{ label: ctaLabel, url: data.resetUrl }}
        footnoteText={`This link expires in ${data.expiresInMinutes} minutes. If you didn't request a reset, you can safely ignore this message.`}
      >
        {paragraphsFromText(bodyText).map((paragraph, index) => (
          <EmailBodyText key={index}>{paragraph}</EmailBodyText>
        ))}
      </EmailLayout>
    ),
  });
}
