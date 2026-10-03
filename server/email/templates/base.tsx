import type { ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { render } from "@react-email/render";
import { appBaseUrl } from "../../config/runtime";

export interface RenderedEmailTemplate {
  subject: string;
  previewText?: string;
  html: string;
  text: string;
}

export const BRAND = {
  primary: "#2f5148",
  primaryDark: "#24403a",
  primarySoft: "#eaf0ed",
  background: "#f0ede4",
  card: "#ffffff",
  border: "#e7e2d6",
  text: "#1a231f",
  muted: "#6b7668",
  mutedSoft: "#9aa39c",
};

/** Splits admin-authored body copy on blank lines into separate paragraphs. */
export function paragraphsFromText(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

/** Fills `{{token}}` placeholders in admin-authored copy with real values. */
export function fillTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(tokens, key) ? tokens[key] : match,
  );
}

/**
 * Renders a React Email element into both HTML and plain-text variants, the
 * two formats every transactional email send needs.
 */
export async function renderEmailTemplate(options: {
  subject: string;
  previewText: string;
  element: React.ReactElement;
}): Promise<RenderedEmailTemplate> {
  const [html, text] = await Promise.all([
    render(options.element),
    render(options.element, { plainText: true }),
  ]);
  return { subject: options.subject, previewText: options.previewText, html, text };
}

const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

/**
 * Shared chrome around every transactional email: a restrained wordmark
 * lockup, a left-aligned card with a soft border/shadow, and a quiet footer.
 * Table-based layout (via react-email's Section) because Outlook desktop
 * ignores flexbox/grid.
 */
export function EmailLayout(props: {
  previewText: string;
  eyebrow: string;
  icon: string;
  heading: string;
  children: ReactNode;
  cta?: { label: string; url: string };
  footnoteText?: string;
}) {
  const { previewText, eyebrow, icon, heading, children, cta, footnoteText } = props;

  return (
    <Html lang="en">
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={{ margin: 0, padding: 0, backgroundColor: BRAND.background, fontFamily: FONT_STACK, WebkitFontSmoothing: "antialiased" }}>
        <Container style={{ maxWidth: 560, margin: "40px auto", padding: "0 20px" }}>
          <table role="presentation" cellPadding={0} cellSpacing={0} style={{ marginBottom: 24 }}>
            <tr>
              <td style={{ width: 36, verticalAlign: "middle" }}>
                {/* PNG, not the SVG the app shows: Gmail and Outlook drop SVG images. */}
                <Img src={`${appBaseUrl}/brand/email-logo.png`} width={36} height={36} alt="" style={{ display: "block", border: 0 }} />
              </td>
              <td style={{ paddingLeft: 9, color: BRAND.text, fontSize: 15, fontWeight: 600, letterSpacing: "-0.01em" }}>
                RenoVote
              </td>
            </tr>
          </table>

          <Section
            style={{
              backgroundColor: BRAND.card,
              border: `1px solid ${BRAND.border}`,
              borderRadius: 16,
              boxShadow: "0 1px 2px rgba(26, 35, 31, 0.04), 0 8px 24px rgba(26, 35, 31, 0.05)",
              padding: "44px 40px",
            }}
          >
            <table role="presentation" cellPadding={0} cellSpacing={0} style={{ marginBottom: 20 }}>
              <tr>
                <td
                  style={{
                    backgroundColor: BRAND.primarySoft,
                    color: BRAND.primary,
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    padding: "5px 10px",
                  }}
                >
                  {icon} {eyebrow}
                </td>
              </tr>
            </table>

            <Heading style={{ margin: "0 0 18px", color: BRAND.text, fontSize: 26, lineHeight: "1.25", fontWeight: 700, letterSpacing: "-0.015em" }}>
              {heading}
            </Heading>

            <div style={{ color: BRAND.text, fontSize: 15, lineHeight: "1.65" }}>{children}</div>

            {cta ? (
              <div style={{ marginTop: 32 }}>
                <Button
                  href={cta.url}
                  style={{
                    backgroundColor: BRAND.primary,
                    color: "#ffffff",
                    fontSize: 15,
                    fontWeight: 600,
                    textDecoration: "none",
                    padding: "13px 28px",
                    borderRadius: 9,
                    display: "inline-block",
                  }}
                >
                  {cta.label}
                </Button>
                <Text style={{ margin: "16px 0 0", color: BRAND.mutedSoft, fontSize: 12.5, lineHeight: "1.6", wordBreak: "break-all" }}>
                  Or paste this link into your browser: <br />
                  <span style={{ color: BRAND.muted }}>{cta.url}</span>
                </Text>
              </div>
            ) : null}

            {footnoteText ? (
              <>
                <div style={{ borderTop: `1px solid ${BRAND.border}`, margin: "28px 0 0" }} />
                <Text style={{ margin: "16px 0 0", color: BRAND.mutedSoft, fontSize: 13, lineHeight: "1.6" }}>{footnoteText}</Text>
              </>
            ) : null}
          </Section>

          <Text style={{ margin: "24px 4px 0", color: BRAND.mutedSoft, fontSize: 12.5, textAlign: "center" }}>
            Sent by RenoVote &middot; Cast your vote, shape the renovation
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailBodyText({ children }: { children: ReactNode }) {
  return <Text style={{ margin: "0 0 14px", color: BRAND.text, fontSize: 15, lineHeight: "1.65" }}>{children}</Text>;
}
