import { log } from "./log";
import { decisionOpenedTemplate, decisionReminderTemplate, projectInvitationTemplate } from "./email/templates";
import { storage } from "./storage";
import { appBaseUrl, isDemoProfile, nonEmpty } from "./config/runtime";

const CLOUDFLARE_API_TOKEN = nonEmpty(process.env.CLOUDFLARE_EMAIL_API_TOKEN);
const CLOUDFLARE_ACCOUNT_ID = nonEmpty(process.env.CLOUDFLARE_ACCOUNT_ID);
const CLOUDFLARE_FROM_EMAIL = nonEmpty(process.env.CLOUDFLARE_EMAIL_FROM);
const BASE_URL = appBaseUrl;

const INVITE_BASE_URL =
  nonEmpty(process.env.INVITATION_ACCEPT_BASE_URL) ?? `${BASE_URL}/accept-invitation`;

const isConfigured = Boolean(
  CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID && CLOUDFLARE_FROM_EMAIL,
);

interface InvitationEmailPayload {
  to: string;
  projectName: string;
  inviterName: string;
  role: string;
  token: string;
}

function buildInvitationUrl(token: string): string {
  try {
    if (INVITE_BASE_URL.includes("{token}")) {
      return INVITE_BASE_URL.replace("{token}", encodeURIComponent(token));
    }
    const url = new URL(INVITE_BASE_URL);
    url.searchParams.set("token", token);
    return url.toString();
  } catch {
    return `${INVITE_BASE_URL}?token=${encodeURIComponent(token)}`;
  }
}

async function sendViaCloudflare(message: {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}): Promise<void> {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/email/sending/send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: CLOUDFLARE_FROM_EMAIL,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        reply_to: CLOUDFLARE_FROM_EMAIL,
        headers: message.headers,
      }),
    },
  );

  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) {
    throw new Error(
      `Cloudflare Email Service error (${response.status}): ${JSON.stringify(body)}`,
    );
  }
}

export async function sendProjectInvitationEmail(
  payload: InvitationEmailPayload,
): Promise<void> {
  // The public demo never sends mail, whatever is configured.
  if (isDemoProfile) return;
  if (!isConfigured) {
    log(
      `[email] Skipping invitation email to ${payload.to} - Cloudflare Email Service is not configured`,
      "email",
    );
    return;
  }

  const acceptUrl = buildInvitationUrl(payload.token);
  const override = await storage.getEmailTemplateOverride("projectInvitation");
  const rendered = await projectInvitationTemplate(
    {
      projectName: payload.projectName,
      inviterName: payload.inviterName,
      role: payload.role,
      acceptUrl,
    },
    override ?? null,
  );

  try {
    await sendViaCloudflare({
      to: payload.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: {
        "X-Entity": "project-invitation",
      },
    });
    log(`[email] Invitation email sent to ${payload.to}`, "email");
  } catch (error) {
    console.error("Failed to send invitation email via Cloudflare Email Service:", error);
    throw error;
  }
}

export interface DecisionEmailPayload {
  to: string;
  kind: "opened" | "reminder";
  decisionId: string;
  decisionTitle: string;
  projectName: string;
  /** When the round closes, if it has a deadline. */
  closesAt: Date | null;
}

export type DecisionEmailSender = (payload: DecisionEmailPayload) => Promise<"sent" | "skipped">;

const dateFormatter = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

/** Emails a household member about a vote. Skipped quietly when email is not configured. */
export const sendDecisionEmail: DecisionEmailSender = async (payload) => {
  if (isDemoProfile) return "skipped";
  if (!isConfigured) {
    log(`[email] Skipping decision ${payload.kind} email to ${payload.to} - Cloudflare Email Service is not configured`, "email");
    return "skipped";
  }
  const key = payload.kind === "opened" ? "decisionOpened" : "decisionReminder";
  const override = await storage.getEmailTemplateOverride(key);
  const template = payload.kind === "opened" ? decisionOpenedTemplate : decisionReminderTemplate;
  const rendered = await template(
    {
      decisionTitle: payload.decisionTitle,
      projectName: payload.projectName,
      voteUrl: `${BASE_URL}/decisions/${payload.decisionId}`,
      deadlineText: payload.closesAt ? `Voting closes ${dateFormatter.format(payload.closesAt)}.` : "",
    },
    override ?? null,
  );
  await sendViaCloudflare({
    to: payload.to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers: { "X-Entity": `decision-${payload.kind}` },
  });
  return "sent";
};
