import { Resend } from "resend";
import { log } from "./vite";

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

  const subject = `You're invited to collaborate on ${payload.projectName}`;
  const previewText = `${payload.inviterName} invited you to join as ${payload.role}.`;

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5;">
      <p>Hi there,</p>
      <p><strong>${payload.inviterName}</strong> invited you to join the project <strong>${payload.projectName}</strong> as a <strong>${payload.role}</strong>.</p>
      <p>Please click the button below to accept the invitation:</p>
      <p style="margin: 24px 0;">
        <a href="${acceptUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none;">
          Accept Invitation
        </a>
      </p>
      <p>If the button does not work, copy and paste this link into your browser:</p>
      <p><a href="${acceptUrl}">${acceptUrl}</a></p>
      <p>This invitation link will expire in 7 days.</p>
      <p>Thanks,<br/>The RenoVote Team</p>
    </div>
  `;

  const text = [
    `Hi there,`,
    `${payload.inviterName} invited you to join the project ${payload.projectName} as a ${payload.role}.`,
    `Accept the invitation: ${acceptUrl}`,
    `This link expires in 7 days.`,
    `Thanks,`,
    `The RenoVote Team`,
  ].join("\n\n");

  try {
    await resendClient.emails.send({
      from: RESEND_FROM_EMAIL,
      to: payload.to,
      subject,
      html,
      text,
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
