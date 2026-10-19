import { RENOVOTE_URL } from "@contracts/showcase-defaults";
import { isDemoProfile } from "../../config/runtime";
import { SANDBOX_LIFETIME_MS } from "../../config/demo-sandbox-policy";
import type { PublicShowcase } from "../../services/showcase-seo";
import { escapeHtml, headTags, type PageHead } from "./seo-html";

/**
 * The text tour: one plain HTML page that says what each part of the
 * app does, readable without JavaScript. The descriptions are written by hand
 * against the product docs (docs-site/pages); the project names, descriptions
 * and links come from the database, so they cannot drift from the app. Wording that is only true of the public demo
 * (sample data, private copies) appears only when it is running.
 */

export const siteName = () => (isDemoProfile ? "RenoVote demo" : "RenoVote");

export const SIGN_UP_URL = RENOVOTE_URL;

interface Feature {
  id: string;
  title: string;
  path: string;
  summary: string[];
}

export const TOUR_FEATURES: readonly Feature[] = [
  {
    id: "ideas",
    title: "Ideas",
    path: "/ideas",
    summary: [
      "Collect the options for a renovation in one place: each idea can have photos, a description, an estimated cost and the products you are considering.",
      "Ideas can be scored, filtered by room and linked to the tasks they belong to.",
    ],
  },
  {
    id: "decisions",
    title: "Decisions and ratings",
    path: "/decisions",
    summary: [
      "A decision narrows several ideas, such as three tiles, to one choice with the people on the project.",
      "Each person rates the options from 1 to 10. RenoVote sets aside the options that scored clearly lowest, shows where people agree, and keeps a record of what was decided.",
    ],
  },
  {
    id: "budget",
    title: "Budget and costs",
    path: "/budget",
    summary: [
      "Compare what each phase was expected to cost with what was actually spent. The page shows total estimated, total actual, and whether you are under or over budget.",
      "Costs are recorded against a task and can be linked to a vendor. A task done by the owner themselves can note its estimated DIY savings.",
    ],
  },
  {
    id: "projects",
    title: "Projects and phases",
    path: "/projects",
    summary: [
      "A project is one renovation at an address. Phases are its stages, such as demolition, rough-in and finish, each with dates, a budget and a status.",
      "Phase progress follows the status of the tasks inside it.",
    ],
  },
  {
    id: "tasks",
    title: "Tasks",
    path: "/tasks",
    summary: [
      "Tasks are the individual jobs inside a phase. Each has a status (pending, in progress or completed), dates, the rooms it covers and its costs.",
      "Photos can be marked as before or after, which is what a public showcase is built from.",
    ],
  },
  {
    id: "purchases",
    title: "Purchases",
    path: "/purchases",
    summary: [
      "Follow each product from considering through chosen, ordered and delivered to installed.",
      "When a product has a lead time and its idea is on a task with a start date, the page shows the latest day to order it so it arrives before the work starts.",
    ],
  },
  {
    id: "vendors",
    title: "Vendors",
    path: "/vendors",
    summary: [
      "Keep contractors and suppliers in one list with their contact details, notes and the total paid to each.",
      "Costs can be linked to a vendor, and the budget can be filtered by vendor.",
    ],
  },
  {
    id: "floorplan",
    title: "Floorplan",
    path: "/floorplan",
    summary: [
      "Upload a drawing of the property and mark named rooms on it. Click a room to filter ideas by that room.",
    ],
  },
  {
    id: "showcase",
    title: "Public showcase",
    path: "/public-preview",
    summary: [
      "A project can be published as a public page that tells the story of the renovation. The owner chooses what visitors see, such as phases, tasks, ideas, budget, vendors and floorplan. Visitors can read and look, but not edit.",
      "Nothing is public until the owner publishes it. The sample renovations below are published this way.",
    ],
  },
];

function paragraphs(lines: readonly string[]): string {
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n");
}

function showcaseList(showcases: readonly PublicShowcase[], origin: string): string {
  if (!showcases.length) return "<p>No sample renovations are published right now.</p>";
  return `<ul>\n${showcases
    .map((showcase) => `<li><a href="${escapeHtml(`${origin}/showcase/${encodeURIComponent(showcase.id)}`)}">${escapeHtml(showcase.name)}</a>: ${escapeHtml(showcase.description)}</li>`)
    .join("\n")}\n</ul>`;
}

export function tourPageHead(origin: string, showcases: readonly PublicShowcase[]): PageHead {
  const canonical = `${origin}/tour`;
  const names = showcases.map((showcase) => showcase.name);
  const description = `A text tour of ${siteName()}: ideas, decisions, budget, projects, tasks, purchases, vendors, floorplan and public showcase${names.length ? `, including ${names.join(" and ")}` : ""}.`;
  return {
    title: `${siteName()} tour`,
    description,
    canonical,
    siteName: siteName(),
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: `${siteName()} tour`,
        description,
        url: canonical,
        isPartOf: { "@type": "WebSite", name: siteName(), url: `${origin}/` },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: showcases.map((showcase, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: showcase.name,
            url: `${origin}/showcase/${encodeURIComponent(showcase.id)}`,
          })),
        },
      },
    ],
  };
}

export function renderTourPage(origin: string, showcases: readonly PublicShowcase[]): string {
  const head = tourPageHead(origin, showcases);
  const hours = Math.round(SANDBOX_LIFETIME_MS / 3_600_000);
  const sections = TOUR_FEATURES.map(
    (feature) => `<section id="${feature.id}">
<h2>${escapeHtml(feature.title)}</h2>
${paragraphs(feature.summary)}
${isDemoProfile ? `<p><a href="${escapeHtml(`${origin}${feature.path}`)}">Open ${escapeHtml(feature.title)} in the live demo</a></p>` : ""}
${feature.id === "showcase" ? `<h3>Sample renovations</h3>\n${showcaseList(showcases, origin)}` : ""}
</section>`,
  ).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(head.title)}</title>
    <meta name="description" content="${escapeHtml(head.description)}" />
    ${headTags(head)}
    <style>
      body { font: 16px/1.6 system-ui, sans-serif; margin: 0; color: #1f2933; background: #fff; }
      header, main, footer { max-width: 46rem; margin: 0 auto; padding: 1rem; }
      nav ul { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; padding: 0; list-style: none; }
      a { color: #0b5cad; }
      section { border-top: 1px solid #d9dee3; margin-top: 1.5rem; }
    </style>
  </head>
  <body>
    <header>
      <h1>${escapeHtml(siteName())} tour</h1>
      ${isDemoProfile
        ? `<p>This is a text description of the RenoVote public demo. It is a demo with sample data, not a real renovation. To use RenoVote for your own renovation, sign up at <a href="${SIGN_UP_URL}">${SIGN_UP_URL}</a>.</p>`
        : `<p>A text description of what RenoVote does, for people and tools that do not run JavaScript. RenoVote is at <a href="${SIGN_UP_URL}">${SIGN_UP_URL}</a>.</p>`}
      <nav aria-label="Tour sections">
        <ul>
${TOUR_FEATURES.map((feature) => `          <li><a href="#${feature.id}">${escapeHtml(feature.title)}</a></li>`).join("\n")}
        </ul>
      </nav>
    </header>
    <main>
${isDemoProfile ? `      <section id="about">
        <h2>About the demo</h2>
        <p>The demo needs no login. Opening the app in a browser gives that browser its own private copy of the sample data, which you can change freely and which lasts about ${hours} hours. Other visitors cannot see your changes. Automated visitors, and anyone without a copy, see a shared read-only version.</p>
        <p><a href="${escapeHtml(`${origin}/`)}">Open the demo home page</a></p>
      </section>
` : ""}${sections}
    </main>
    <footer>
      <p>${escapeHtml(siteName())}. ${isDemoProfile ? "Sign up at" : "Learn more at"} <a href="${SIGN_UP_URL}">${SIGN_UP_URL}</a>.</p>
    </footer>
  </body>
</html>
`;
}
