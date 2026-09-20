export interface RenderedEmailTemplate {
  subject: string;
  previewText?: string;
  html: string;
  text: string;
}

export type EmailTemplate<TPayload> = (payload: TPayload) => RenderedEmailTemplate;

export function renderTemplate<TPayload>(
  template: EmailTemplate<TPayload>,
  payload: TPayload,
): RenderedEmailTemplate {
  return template(payload);
}

const BRAND = {
  primary: "#2f5148",
  primaryDark: "#24403a",
  background: "#f5f2eb",
  card: "#ffffff",
  border: "#e7e2d6",
  text: "#1f2a24",
  muted: "#6b7668",
};

/**
 * Shared chrome around every transactional email: brand header, a rounded
 * card, a decorative emoji badge (no hosted image asset to depend on), and a
 * footer. Table-based layout because Outlook desktop ignores flexbox/grid.
 */
export function renderEmailLayout(options: {
  previewText: string;
  eyebrow: string;
  icon: string;
  heading: string;
  bodyHtml: string;
  cta?: { label: string; url: string };
  footnoteHtml?: string;
}): string {
  const { previewText, eyebrow, icon, heading, bodyHtml, cta, footnoteHtml } = options;

  return `<!doctype html>
<html lang="en">
  <body style="margin:0; padding:0; background-color:${BRAND.background}; font-family:'Segoe UI', Helvetica, Arial, sans-serif;">
    <div style="display:none; max-height:0; overflow:hidden; opacity:0;">
      ${previewText}${"&nbsp;&zwnj;".repeat(40)}
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${BRAND.background}; padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px; background-color:${BRAND.card}; border:1px solid ${BRAND.border}; border-radius:16px; overflow:hidden;">
            <tr>
              <td style="background-color:${BRAND.primary}; padding:20px 32px;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="width:32px; height:32px; background-color:${BRAND.primaryDark}; border-radius:8px; text-align:center; vertical-align:middle; font-size:16px;">🏠</td>
                    <td style="padding-left:10px; color:#ffffff; font-size:16px; font-weight:700; letter-spacing:-0.01em;">RenoVote</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:40px 32px 8px; text-align:center;">
                <div style="font-size:40px; line-height:1;">${icon}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 40px 0; text-align:center;">
                <p style="margin:0 0 6px; color:${BRAND.muted}; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em;">${eyebrow}</p>
                <h1 style="margin:0 0 20px; color:${BRAND.text}; font-size:24px; line-height:1.3; font-weight:700;">${heading}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:0 40px; color:${BRAND.text}; font-size:15px; line-height:1.6;">
                ${bodyHtml}
              </td>
            </tr>
            ${cta ? `<tr>
              <td style="padding:28px 40px 8px; text-align:center;">
                <a href="${cta.url}" style="display:inline-block; background-color:${BRAND.primary}; color:#ffffff; font-size:15px; font-weight:600; text-decoration:none; padding:14px 32px; border-radius:8px;">${cta.label}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 40px 0; text-align:center;">
                <p style="margin:0; color:${BRAND.muted}; font-size:12px; line-height:1.6; word-break:break-all;">
                  Or paste this link into your browser:<br/>
                  <a href="${cta.url}" style="color:${BRAND.primary};">${cta.url}</a>
                </p>
              </td>
            </tr>` : ""}
            ${footnoteHtml ? `<tr>
              <td style="padding:24px 40px 0; text-align:center;">
                <p style="margin:0; color:${BRAND.muted}; font-size:12px; line-height:1.6;">${footnoteHtml}</p>
              </td>
            </tr>` : ""}
            <tr>
              <td style="padding:32px 40px 32px; text-align:center; border-top:1px solid ${BRAND.border}; margin-top:24px;">
                <p style="margin:24px 0 0; color:${BRAND.muted}; font-size:12px;">Sent by RenoVote &middot; Cast your vote, shape the renovation</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
