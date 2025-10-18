import { RenderedEmailTemplate } from "./base";

export interface ProjectInvitationTemplateData {
  projectName: string;
  inviterName: string;
  role: string;
  acceptUrl: string;
}

export function projectInvitationTemplate(
  data: ProjectInvitationTemplateData,
): RenderedEmailTemplate {
  const subject = `You're invited to collaborate on ${data.projectName}`;
  const previewText = `${data.inviterName} invited you to join as ${data.role}.`;

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5;">
      <p>Hi there,</p>
      <p><strong>${data.inviterName}</strong> invited you to join the project <strong>${data.projectName}</strong> as a <strong>${data.role}</strong>.</p>
      <p>Please click the button below to accept the invitation:</p>
      <p style="margin: 24px 0;">
        <a href="${data.acceptUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none;">
          Accept Invitation
        </a>
      </p>
      <p>If the button does not work, copy and paste this link into your browser:</p>
      <p><a href="${data.acceptUrl}">${data.acceptUrl}</a></p>
      <p>This invitation link will expire in 7 days.</p>
      <p>Thanks,<br/>The RenoVote Team</p>
    </div>
  `;

  const textLines = [
    "Hi there,",
    `${data.inviterName} invited you to join the project ${data.projectName} as a ${data.role}.`,
    `Accept the invitation: ${data.acceptUrl}`,
    "This link expires in 7 days.",
    "Thanks,",
    "The RenoVote Team",
  ];

  return {
    subject,
    previewText,
    html,
    text: textLines.join("\n\n"),
  };
}
