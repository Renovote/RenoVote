import { EmailBodyText, EmailLayout, fillTokens, paragraphsFromText, renderEmailTemplate, type RenderedEmailTemplate } from "./base";
import type { EmailTemplateContent, EmailTemplateContentOverride } from "./types";

export interface WelcomeUserTemplateData {
  userName: string;
  dashboardUrl: string;
}

export const welcomeUserDefaults: EmailTemplateContent = {
  subject: "Welcome to RenoVote!",
  heading: "Welcome, {{userName}}!",
  bodyText:
    "We're excited to help you plan, organize, and track every part of your renovation.\n\nHead to your dashboard to explore phases, tasks, and ideas, and start tracking your budget.",
  ctaLabel: "Go to dashboard",
};

export async function welcomeUserTemplate(
  data: WelcomeUserTemplateData,
  override?: EmailTemplateContentOverride,
): Promise<RenderedEmailTemplate> {
  const tokens = { userName: data.userName };
  const subject = fillTokens(override?.subject || welcomeUserDefaults.subject, tokens);
  const heading = fillTokens(override?.heading || welcomeUserDefaults.heading, tokens);
  const bodyText = fillTokens(override?.bodyText || welcomeUserDefaults.bodyText, tokens);
  const ctaLabel = override?.ctaLabel || welcomeUserDefaults.ctaLabel;
  const previewText = "Start planning your renovation projects today.";

  return renderEmailTemplate({
    subject,
    previewText,
    element: (
      <EmailLayout
        previewText={previewText}
        eyebrow="Welcome"
        icon="🎉"
        heading={heading}
        cta={{ label: ctaLabel, url: data.dashboardUrl }}
      >
        {paragraphsFromText(bodyText).map((paragraph, index) => (
          <EmailBodyText key={index}>{paragraph}</EmailBodyText>
        ))}
      </EmailLayout>
    ),
  });
}
