import { welcomeUserTemplate, welcomeUserDefaults } from "./welcomeUser";
import { passwordResetTemplate, passwordResetDefaults } from "./passwordReset";
import { projectInvitationTemplate, projectInvitationDefaults } from "./projectInvitation";
import { decisionOpenedDefaults, decisionOpenedTemplate, decisionReminderDefaults, decisionReminderTemplate } from "./decisionNotice";
import type { RenderedEmailTemplate } from "./base";
import {
  EMAIL_TEMPLATE_KEYS,
  type EmailTemplateContent,
  type EmailTemplateContentOverride,
  type EmailTemplateKey,
} from "./types";

export const emailTemplateDefaults: Record<EmailTemplateKey, EmailTemplateContent> = {
  welcomeUser: welcomeUserDefaults,
  passwordReset: passwordResetDefaults,
  projectInvitation: projectInvitationDefaults,
  decisionOpened: decisionOpenedDefaults,
  decisionReminder: decisionReminderDefaults,
};

export const emailTemplateLabels: Record<EmailTemplateKey, string> = {
  welcomeUser: "Welcome email",
  passwordReset: "Password reset",
  projectInvitation: "Project invitation",
  decisionOpened: "Decision opened",
  decisionReminder: "Decision reminder",
};

/**
 * Renders a template with representative sample data, for the in-app editor's
 * live preview. Never used for real sends — those go through the dedicated
 * `xxxTemplate()` functions with real recipient data.
 */
export function renderSampleEmailTemplate(
  key: EmailTemplateKey,
  override?: EmailTemplateContentOverride,
): Promise<RenderedEmailTemplate> {
  switch (key) {
    case "welcomeUser":
      return welcomeUserTemplate({ userName: "Avery", dashboardUrl: "https://example.com/dashboard" }, override);
    case "passwordReset":
      return passwordResetTemplate(
        { userName: "Avery", resetUrl: "https://example.com/reset-password?token=sample-token", expiresInMinutes: 30 },
        override,
      );
    case "decisionOpened":
      return decisionOpenedTemplate(
        { decisionTitle: "Backsplash tile", projectName: "Historic Loft Kitchen", voteUrl: "https://example.com/decisions/sample", deadlineText: "Voting closes on Friday." },
        override,
      );
    case "decisionReminder":
      return decisionReminderTemplate(
        { decisionTitle: "Backsplash tile", projectName: "Historic Loft Kitchen", voteUrl: "https://example.com/decisions/sample", deadlineText: "Voting closes tomorrow." },
        override,
      );
    case "projectInvitation":
      return projectInvitationTemplate(
        {
          projectName: "Historic Loft Kitchen",
          inviterName: "Avery Stone",
          role: "collaborator",
          acceptUrl: "https://example.com/accept-invitation?token=sample-token",
        },
        override,
      );
  }
}

export function isEmailTemplateKey(value: string): value is EmailTemplateKey {
  return (EMAIL_TEMPLATE_KEYS as readonly string[]).includes(value);
}
