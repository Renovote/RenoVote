/** The admin-editable copy for a transactional email template. */
export interface EmailTemplateContent {
  subject: string;
  heading: string;
  bodyText: string;
  ctaLabel: string;
}

/** A possibly-partial, possibly-null-valued override, as stored in the DB or drafted in the editor. */
export type EmailTemplateContentOverride = {
  [K in keyof EmailTemplateContent]?: string | null;
} | null;

export const EMAIL_TEMPLATE_KEYS = ["welcomeUser", "passwordReset", "projectInvitation", "decisionOpened", "decisionReminder"] as const;
export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];
