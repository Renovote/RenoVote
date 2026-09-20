import { RenderedEmailTemplate, renderEmailLayout } from "./base";

export interface WelcomeUserTemplateData {
  userName: string;
  dashboardUrl: string;
}

export function welcomeUserTemplate(
  data: WelcomeUserTemplateData,
): RenderedEmailTemplate {
  const subject = "Welcome to RenoVote!";
  const previewText = "Start planning your renovation projects today.";

  const html = renderEmailLayout({
    previewText,
    eyebrow: "Welcome",
    icon: "🎉",
    heading: `Welcome, ${data.userName}!`,
    bodyHtml: `
      <p style="margin:0 0 16px;">We're excited to help you plan, organize, and track every part of your renovation.</p>
      <p style="margin:0;">Head to your dashboard to explore phases, tasks, and ideas, and start tracking your budget.</p>
    `,
    cta: { label: "Go to dashboard", url: data.dashboardUrl },
  });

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
