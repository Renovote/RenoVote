/**
 * Pure helpers for putting title, description, social and structured-data tags
 * into the client's index.html before it is sent, so a crawler that does not
 * run JavaScript still reads them. See server/http/routes/seo.ts for where the
 * values come from.
 */

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** A JSON-LD block. `<` is escaped so no value can close the script element early. */
export function jsonLdScript(data: unknown): string {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `<script type="application/ld+json">${json}</script>`;
}

export interface PageHead {
  title: string;
  description: string;
  /** Absolute URL of this page. */
  canonical: string;
  /** Absolute URL of a preview image, if there is one. */
  image?: string | null;
  /** "website" for the home page and tour, "article" for a showcase. */
  ogType?: string;
  siteName: string;
  /** Structured data objects, each written as its own JSON-LD block. */
  jsonLd?: unknown[];
  noindex?: boolean;
  /** Plain-text fallback shown to anything that does not run scripts. Already-safe HTML. */
  noscriptHtml?: string;
}

export function headTags(head: PageHead): string {
  const t = escapeHtml(head.title);
  const d = escapeHtml(head.description);
  const url = escapeHtml(head.canonical);
  const tags = [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:site_name" content="${escapeHtml(head.siteName)}" />`,
    `<meta property="og:type" content="${escapeHtml(head.ogType ?? "website")}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta name="twitter:card" content="${head.image ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
  ];
  if (head.image) {
    const image = escapeHtml(head.image);
    tags.push(`<meta property="og:image" content="${image}" />`, `<meta name="twitter:image" content="${image}" />`);
  }
  if (head.noindex) tags.push(`<meta name="robots" content="noindex" />`);
  for (const block of head.jsonLd ?? []) tags.push(jsonLdScript(block));
  return tags.join("\n    ");
}

/**
 * Returns `html` with its <title> and description replaced and the other tags
 * added before </head>. Any markup that is not found is left alone, so a client
 * build that changes its shell does not break serving.
 */
export function injectHead(html: string, head: PageHead): string {
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(head.title)}</title>`);
  const description = `<meta name="description" content="${escapeHtml(head.description)}" />`;
  out = /<meta\s+name=["']description["'][^>]*>/i.test(out)
    ? out.replace(/<meta\s+name=["']description["'][^>]*>/i, () => description)
    : out.replace(/<\/head>/i, () => `    ${description}\n  </head>`);
  out = out.replace(/<\/head>/i, () => `    ${headTags(head)}\n  </head>`);
  if (head.noscriptHtml) out = out.replace(/<div id="root"><\/div>/i, (root) => `${root}\n    <noscript>${head.noscriptHtml}</noscript>`);
  return out;
}
