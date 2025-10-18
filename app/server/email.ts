import { Resend } from "resend";
import { log } from "./vite";
import {
  projectInvitationTemplate,
  renderTemplate,
} from "./email/templates";

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL;
const BASE_URL =
  process.env.BASE_URL ??
  process.env.APP_BASE_URL ??
  `http://localhost:${process.env.PORT ?? "5000"}`;

const INVITE_BASE_URL =
  process.env.INVITATION_ACCEPT_BASE_URL ?? `${BASE_URL}/accept-invitation`;

const resendClient = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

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

export async function sendProjectInvitationEmail(
  payload: InvitationEmailPayload,
): Promise<void> {
  if (!resendClient || !RESEND_FROM_EMAIL) {
    log(
      `[email] Skipping invitation email to ${payload.to} - Resend is not configured`,
      "email",
    );
    return;
  }

  const acceptUrl = buildInvitationUrl(payload.token);
  const rendered = renderTemplate(projectInvitationTemplate, {
    projectName: payload.projectName,
    inviterName: payload.inviterName,
    role: payload.role,
    acceptUrl,
  });

  try {
    await resendClient.emails.send({
      from: RESEND_FROM_EMAIL,
      to: payload.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: {
        "X-Entity": "project-invitation",
      },
      replyTo: RESEND_FROM_EMAIL,
    });
    log(`[email] Invitation email sent to ${payload.to}`, "email");
  } catch (error) {
    console.error("Failed to send invitation email via Resend:", error);
    throw error;
  }
}
