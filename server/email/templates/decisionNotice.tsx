import { EmailBodyText, EmailLayout, fillTokens, paragraphsFromText, renderEmailTemplate, type RenderedEmailTemplate } from "./base";
import type { EmailTemplateContent, EmailTemplateContentOverride } from "./types";

export interface DecisionNoticeTemplateData {
  decisionTitle: string;
  projectName: string;
  voteUrl: string;
  /** For example "Voting closes Friday, March 5." or an empty string when there is no deadline. */
  deadlineText: string;
}

export const decisionOpenedDefaults: EmailTemplateContent = {
  subject: "Your vote is needed: {{decisionTitle}}",
  heading: "A decision is open for voting",
  bodyText:
    "{{projectName}} has opened a vote on \"{{decisionTitle}}\".\n\nRate the options and submit your ballot so the decision reflects everyone. {{deadlineText}}",
  ctaLabel: "Cast your vote",
};

export const decisionReminderDefaults: EmailTemplateContent = {
  subject: "Reminder: vote on {{decisionTitle}}",
  heading: "Your vote is still needed",
  bodyText:
    "{{projectName}} is waiting on your ballot for \"{{decisionTitle}}\".\n\nIt only takes a minute. {{deadlineText}}",
  ctaLabel: "Cast your vote",
};

async function render(
  defaults: EmailTemplateContent,
  eyebrow: string,
  icon: string,
  data: DecisionNoticeTemplateData,
  override?: EmailTemplateContentOverride,
): Promise<RenderedEmailTemplate> {
  const tokens = {
    decisionTitle: data.decisionTitle,
    projectName: data.projectName,
    deadlineText: data.deadlineText,
  };
  const subject = fillTokens(override?.subject || defaults.subject, tokens);
  const heading = fillTokens(override?.heading || defaults.heading, tokens);
  const bodyText = fillTokens(override?.bodyText || defaults.bodyText, tokens).trim();
  const ctaLabel = override?.ctaLabel || defaults.ctaLabel;
  const previewText = `${data.decisionTitle} in ${data.projectName}`;

  return renderEmailTemplate({
    subject,
    previewText,
    element: (
      <EmailLayout previewText={previewText} eyebrow={eyebrow} icon={icon} heading={heading} cta={{ label: ctaLabel, url: data.voteUrl }}>
        {paragraphsFromText(bodyText).map((paragraph, index) => (
          <EmailBodyText key={index}>{paragraph}</EmailBodyText>
        ))}
      </EmailLayout>
    ),
  });
}

export const decisionOpenedTemplate = (data: DecisionNoticeTemplateData, override?: EmailTemplateContentOverride) =>
  render(decisionOpenedDefaults, "Decision", "🗳️", data, override);

export const decisionReminderTemplate = (data: DecisionNoticeTemplateData, override?: EmailTemplateContentOverride) =>
  render(decisionReminderDefaults, "Reminder", "⏰", data, override);
