import { Hono, type Context } from "hono";
import { isDemoProfile, nonEmpty } from "../../config/runtime";
import { AI_CRAWLER_NAMES } from "../../config/bot-agents";
import { getPublicShowcase, listPublicShowcases, type PublicShowcase } from "../../services/showcase-seo";
import { escapeHtml, injectHead, type PageHead } from "../lib/seo-html";
import { SIGN_UP_URL, TOUR_FEATURES, renderTourPage, siteName } from "../lib/tour-html";
import { RENOVOTE_URL } from "@contracts/showcase-defaults";
import type { AuthVariables } from "../middleware/auth";

/**
 * What a workspace tells crawlers and agents: a text tour, llms.txt, robots.txt
 * and sitemap.xml as routes, and real head tags put into the client's index.html
 * as it is served (decorateIndexHtml). It works the same on every deployment and
 * only lists what is already public. Wording that is true only of the public demo
 * is switched on by isDemoProfile; the signed-in app pages are described in the
 * demo (where they open without a login) and marked noindex everywhere else.
 */

const SITE_NAME = siteName();
const HOME_TITLE = `${SITE_NAME}: plan, vote on and share a home renovation`;
const HOME_DESCRIPTION = isDemoProfile
  ? "Try RenoVote with sample data: collect ideas, rate options together, track budget and costs, plan phases and tasks, and share a public renovation showcase. No login needed."
  : "RenoVote: collect ideas, rate options together, track budget and costs, plan phases and tasks, and share a public renovation showcase.";

/** App pages, and what each is for. Descriptions follow the tour. */
const APP_PAGES: Record<string, { title: string; description: string }> = Object.fromEntries(
  TOUR_FEATURES.map((feature) => [
    feature.path,
    { title: `${feature.title} | ${SITE_NAME}`, description: feature.summary[0] },
  ]),
);

/** This deployment's public address: the configured one if there is one, else the address the request came in on. */
export function siteOrigin(c: Context): string {
  const configured = nonEmpty(process.env.BASE_URL) ?? nonEmpty(process.env.APP_BASE_URL);
  return (configured ?? new URL(c.req.url).origin).replace(/\/+$/, "");
}

const showcaseUrl = (origin: string, showcase: PublicShowcase) => `${origin}/showcase/${encodeURIComponent(showcase.id)}`;

/** An image the page stores as a path or URL, as an absolute URL a crawler can fetch. */
function absoluteImage(origin: string, imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  return imageUrl.startsWith("/") ? `${origin}${imageUrl}` : null;
}

const website = (origin: string) => ({ "@type": "WebSite", name: SITE_NAME, url: `${origin}/` });

export function showcaseHead(origin: string, showcase: PublicShowcase): PageHead {
  const url = showcaseUrl(origin, showcase);
  const image = absoluteImage(origin, showcase.imageUrl);
  return {
    title: `${showcase.name} | ${SITE_NAME}`,
    description: showcase.description,
    canonical: url,
    image,
    ogType: "article",
    siteName: SITE_NAME,
    // A visitor's own public copy is theirs: let people open it, but keep it out of search.
    noindex: showcase.isVisitorCopy,
    // For readers that run no script. The credit is the same one the page's footer shows.
    noscriptHtml: `<h1>${escapeHtml(showcase.name)}</h1><p>${escapeHtml(showcase.description)}</p>${showcase.showCredit ? `<p>Powered by <a href="${RENOVOTE_URL}" rel="noopener">RenoVote</a></p>` : ""}`,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: showcase.name,
        description: showcase.description,
        url,
        ...(image ? { image } : {}),
        isPartOf: website(origin),
      },
    ],
  };
}

function homeHead(origin: string, showcases: PublicShowcase[]): PageHead {
  const links = showcases.map((showcase) => `<li><a href="${escapeHtml(showcaseUrl(origin, showcase))}">${escapeHtml(showcase.name)}</a></li>`).join("");
  return {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    canonical: `${origin}/`,
    siteName: SITE_NAME,
    jsonLd: [{ "@context": "https://schema.org", ...website(origin), description: HOME_DESCRIPTION }],
    noscriptHtml: `<h1>${escapeHtml(SITE_NAME)}</h1><p>${escapeHtml(HOME_DESCRIPTION)}</p><p><a href="${escapeHtml(origin)}/tour">Read the text tour</a>. Sign up at <a href="${SIGN_UP_URL}">${SIGN_UP_URL}</a>.</p>${links ? `<ul>${links}</ul>` : ""}`,
  };
}

function appPageHead(origin: string, pathname: string): PageHead | null {
  const page = APP_PAGES[pathname];
  if (!page) return null;
  return {
    title: page.title,
    description: page.description,
    canonical: `${origin}${pathname}`,
    siteName: SITE_NAME,
    noindex: !isDemoProfile,
    noscriptHtml: `<h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.description)}</p><p>This page needs JavaScript to show the sample data. <a href="${escapeHtml(origin)}/tour">Read the text tour instead</a>.</p>`,
  };
}

/**
 * The client's index.html with this page's real tags in it.
 * Anything it has nothing to say about (and every other deployment) gets the
 * built file back untouched.
 */
export async function decorateIndexHtml(c: Context, html: string): Promise<string> {
  try {
    const origin = siteOrigin(c);
    const pathname = new URL(c.req.url).pathname.replace(/(.)\/+$/, "$1");
    let head: PageHead | null = null;
    if (pathname === "/") {
      head = homeHead(origin, await listPublicShowcases());
    } else if (/^\/showcase\/[^/]+$/.test(pathname)) {
      const showcase = await getPublicShowcase(decodeURIComponent(pathname.slice("/showcase/".length)));
      head = showcase ? showcaseHead(origin, showcase) : null;
    } else {
      head = appPageHead(origin, pathname);
    }
    return head ? injectHead(html, head) : html;
  } catch (error) {
    // A page without tags is better than no page.
    console.warn("[seo] could not add page tags", error);
    return html;
  }
}

const seoRoutes = new Hono<{ Variables: AuthVariables }>();

seoRoutes.get("/tour", async (c) => {
  c.header("Cache-Control", "public, max-age=300");
  return c.html(renderTourPage(siteOrigin(c), await listPublicShowcases()));
});

seoRoutes.get("/llms.txt", async (c) => {
  const origin = siteOrigin(c);
  const showcases = await listPublicShowcases();
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${HOME_DESCRIPTION}${isDemoProfile ? ` This is a demo with sample data; sign up at ${SIGN_UP_URL}.` : ""}`,
    "",
    "## Tour",
    "",
    `- [Tour](${origin}/tour): a text description of every part of the app`,
    ...TOUR_FEATURES.map((feature) => `- [${feature.title}](${origin}/tour#${feature.id}): ${feature.summary[0]}`),
    "",
    "## Sample renovations",
    "",
    ...(showcases.length ? showcases.map((showcase) => `- [${showcase.name}](${showcaseUrl(origin, showcase)}): ${showcase.description}`) : ["- None are published right now."]),
    "",
    "## Optional",
    "",
    `- [Home page](${origin}/): the live app, which needs JavaScript`,
    `- [RenoVote](${SIGN_UP_URL}): the product${isDemoProfile ? ", with sign-up" : ""}`,
    "",
  ];
  c.header("Cache-Control", "public, max-age=300");
  return c.text(lines.join("\n"));
});

seoRoutes.get("/robots.txt", (c) => {
  const origin = siteOrigin(c);
  // A crawler that matches a named group ignores the "*" group, so the rule is repeated in each.
  const rules = ["Allow: /", "Disallow: /api/"];
  const lines = [
    "User-agent: *",
    ...rules,
    "",
    ...AI_CRAWLER_NAMES.flatMap((name) => [`User-agent: ${name}`, ...rules, ""]),
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ];
  c.header("Cache-Control", "public, max-age=3600");
  return c.text(lines.join("\n"));
});

seoRoutes.get("/sitemap.xml", async (c) => {
  const origin = siteOrigin(c);
  const showcases = (await listPublicShowcases()).filter((showcase) => !showcase.isVisitorCopy);
  const urls = [`${origin}/`, `${origin}/tour`, ...showcases.map((showcase) => showcaseUrl(origin, showcase))];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `  <url><loc>${escapeHtml(url)}</loc></url>`).join("\n")}\n</urlset>\n`;
  c.header("Content-Type", "application/xml; charset=utf-8");
  c.header("Cache-Control", "public, max-age=300");
  return c.body(xml);
});

export default seoRoutes;
