import { RenderedEmailTemplate } from "./base";

export interface WelcomeUserTemplateData {
  userName: string;
  dashboardUrl: string;
}

export function welcomeUserTemplate(
  data: WelcomeUserTemplateData,
): RenderedEmailTemplate {
  const subject = "Welcome to RenoVote!";
  const previewText = "Start planning your renovation projects today.";

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5;">
      <p>Hi ${data.userName},</p>
      <p>Welcome to <strong>RenoVote</strong>! We're excited to help you plan, organise, and track every part of your renovation projects.</p>
      <p>Visit your dashboard to explore phases, tasks, ideas, and more.</p>
      <p style="margin: 24px 0;">
        <a href="${data.dashboardUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none;">
          Go to dashboard
        </a>
      </p>
      <p>If the button does not work, copy and paste this link into your browser:</p>
      <p><a href="${data.dashboardUrl}">${data.dashboardUrl}</a></p>
      <p>Happy renovating!<br/>The RenoVote Team</p>
    </div>
  `;

  const textLines = [
    `Hi ${data.userName},`,
    "Welcome to RenoVote! We're excited to help you plan, organise, and track your renovation projects.",
    `Visit your dashboard: ${data.dashboardUrl}`,
    "Happy renovating!",
    "The RenoVote Team",
  ];

  return {
    subject,
    previewText,
    html,
    text: textLines.join("\n\n"),
  };
}
