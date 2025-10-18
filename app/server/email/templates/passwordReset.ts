import { RenderedEmailTemplate } from "./base";

export interface PasswordResetTemplateData {
  userName: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export function passwordResetTemplate(
  data: PasswordResetTemplateData,
): RenderedEmailTemplate {
  const subject = "Reset your RenoVote password";
  const previewText = "Use the link inside to choose a new password.";

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5;">
      <p>Hi ${data.userName},</p>
      <p>We received a request to reset your RenoVote password. Click the button below to create a new one.</p>
      <p style="margin: 24px 0;">
        <a href="${data.resetUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none;">
          Reset Password
        </a>
      </p>
      <p>If the button does not work, copy and paste this link into your browser:</p>
      <p><a href="${data.resetUrl}">${data.resetUrl}</a></p>
      <p>This link expires in ${data.expiresInMinutes} minutes. If you didn’t request a reset, you can safely ignore this message.</p>
      <p>Thanks,<br/>The RenoVote Team</p>
    </div>
  `;

  const textLines = [
    `Hi ${data.userName},`,
    "We received a request to reset your RenoVote password.",
    `Reset your password: ${data.resetUrl}`,
    `This link expires in ${data.expiresInMinutes} minutes.`,
    "If you didn't request a reset, you can ignore this message.",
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
