import type { ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { render } from "@react-email/render";

export interface RenderedEmailTemplate {
  subject: string;
  previewText?: string;
  html: string;
  text: string;
}

export const BRAND = {
  primary: "#2f5148",
  primaryDark: "#24403a",
  background: "#f5f2eb",
  card: "#ffffff",
  border: "#e7e2d6",
  text: "#1f2a24",
  muted: "#6b7668",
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

/**
 * Shared chrome around every transactional email: brand header, a rounded
 * card, a decorative emoji badge (no hosted image asset to depend on), and a
 * footer. Table-based layout (via react-email's Section/Row) because Outlook
 * desktop ignores flexbox/grid.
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
      <Body style={{ margin: 0, padding: 0, backgroundColor: BRAND.background, fontFamily: "'Segoe UI', Helvetica, Arial, sans-serif" }}>
        <Container style={{ maxWidth: 560, margin: "32px auto", backgroundColor: BRAND.card, border: `1px solid ${BRAND.border}`, borderRadius: 16, overflow: "hidden" }}>
          <Section style={{ backgroundColor: BRAND.primary, padding: "20px 32px" }}>
            <table role="presentation" cellPadding={0} cellSpacing={0}>
              <tr>
                <td style={{ width: 32, height: 32, backgroundColor: BRAND.primaryDark, borderRadius: 8, textAlign: "center", verticalAlign: "middle", fontSize: 16 }}>
                  🏠
                </td>
                <td style={{ paddingLeft: 10, color: "#ffffff", fontSize: 16, fontWeight: 700, letterSpacing: "-0.01em" }}>
                  RenoVote
                </td>
              </tr>
            </table>
          </Section>
          <Section style={{ padding: "40px 32px 8px", textAlign: "center" }}>
            <div style={{ fontSize: 40, lineHeight: 1 }}>{icon}</div>
          </Section>
          <Section style={{ padding: "8px 40px 0", textAlign: "center" }}>
            <Text style={{ margin: "0 0 6px", color: BRAND.muted, fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {eyebrow}
            </Text>
            <Heading style={{ margin: "0 0 20px", color: BRAND.text, fontSize: 24, lineHeight: "1.3", fontWeight: 700 }}>
              {heading}
            </Heading>
          </Section>
          <Section style={{ padding: "0 40px", color: BRAND.text, fontSize: 15, lineHeight: "1.6" }}>
            {children}
          </Section>
          {cta ? (
            <>
              <Section style={{ padding: "28px 40px 8px", textAlign: "center" }}>
                <Button
                  href={cta.url}
                  style={{ backgroundColor: BRAND.primary, color: "#ffffff", fontSize: 15, fontWeight: 600, textDecoration: "none", padding: "14px 32px", borderRadius: 8 }}
                >
                  {cta.label}
                </Button>
              </Section>
              <Section style={{ padding: "8px 40px 0", textAlign: "center" }}>
                <Text style={{ margin: 0, color: BRAND.muted, fontSize: 12, lineHeight: "1.6", wordBreak: "break-all" }}>
                  Or paste this link into your browser:
                  <br />
                  {cta.url}
                </Text>
              </Section>
            </>
          ) : null}
          {footnoteText ? (
            <Section style={{ padding: "24px 40px 0", textAlign: "center" }}>
              <Text style={{ margin: 0, color: BRAND.muted, fontSize: 12, lineHeight: "1.6" }}>{footnoteText}</Text>
            </Section>
          ) : null}
          <Section style={{ padding: "32px 40px 32px", textAlign: "center", borderTop: `1px solid ${BRAND.border}`, marginTop: 24 }}>
            <Text style={{ margin: "24px 0 0", color: BRAND.muted, fontSize: 12 }}>
              Sent by RenoVote &middot; Cast your vote, shape the renovation
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailBodyText({ children }: { children: ReactNode }) {
  return <Text style={{ margin: "0 0 16px" }}>{children}</Text>;
}
