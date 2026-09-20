import { RenderedEmailTemplate, renderEmailLayout } from "./base";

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

  const html = renderEmailLayout({
    previewText,
    eyebrow: "Project invitation",
    icon: "🤝",
    heading: `Join ${data.projectName}`,
    bodyHtml: `
      <p style="margin:0 0 16px;"><strong>${data.inviterName}</strong> invited you to collaborate on <strong>${data.projectName}</strong> as a <strong>${data.role}</strong>.</p>
      <p style="margin:0;">Accept the invitation below to see phases, tasks, ideas, and the budget as it comes together.</p>
    `,
    cta: { label: "Accept invitation", url: data.acceptUrl },
    footnoteHtml: "This invitation link will expire in 7 days.",
  });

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
