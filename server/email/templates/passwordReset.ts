import { RenderedEmailTemplate, renderEmailLayout } from "./base";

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

  const html = renderEmailLayout({
    previewText,
    eyebrow: "Password reset",
    icon: "🔒",
    heading: `Reset your password, ${data.userName}`,
    bodyHtml: `
      <p style="margin:0;">We received a request to reset your RenoVote password. Click the button below to choose a new one.</p>
    `,
    cta: { label: "Reset password", url: data.resetUrl },
    footnoteHtml: `This link expires in ${data.expiresInMinutes} minutes. If you didn't request a reset, you can safely ignore this message.`,
  });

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
