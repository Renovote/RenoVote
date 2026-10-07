// Renders the marketing images from the seeded demo's screenshots:
//
//   dist/marketing/widescreen-1920x1080.png     (16:9)  public showcase over vendors
//   dist/marketing/square-1080x1080.png         (1:1)   budget with the phone showcase
//   dist/marketing/widescreen-2-1920x1080.png   (16:9)  tasks over projects
//   dist/marketing/square-2-1080x1080.png       (1:1)   floorplan with the phone floorplan
//
//   bun run marketing
//
// Every image features different screens of the seeded demo. Needs
// dist/showcase/screenshots/ (run `bun scripts/showcase-capture.ts` first, which
// starts a throwaway demo instance). Dashboard screens are cropped to their content
// (no sidebar) so the shots read as the product, not as a window.
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const SHOTS = path.resolve("dist/showcase/screenshots");
const OUT = path.resolve("dist/marketing");

for (const needed of ["showcase.png", "vendors.png", "budget.png", "m-showcase.png", "tasks.png", "projects.png", "floorplan.png", "m-floorplan.png"]) {
  if (!existsSync(path.join(SHOTS, needed))) throw new Error(`Missing ${needed}; run: bun scripts/showcase-capture.ts`);
}
const src = (name: string) => `file://${path.join(SHOTS, name)}`;

// The dashboard screenshots are 1280px wide with a 221px sidebar. Showing only the
// content (82.7% of the width) needs the image drawn 1/0.827 as wide and shifted left.
const SIDEBAR = 221 / 1280;
const CONTENT_ASPECT = (1280 * (1 - SIDEBAR)) / 720;

const css = `
  :root { --bg: hsl(48 33% 97%); --fg: hsl(140 20% 18%); --muted: hsl(140 8% 38%); --primary: hsl(142 22% 24%); --accent: hsl(77 26% 88%); }
  * { box-sizing: border-box; margin: 0; }
  html, body { overflow: hidden; background: var(--bg); font-family: system-ui, -apple-system, sans-serif; color: var(--fg); }
  .stage { position: relative; overflow: hidden; background: linear-gradient(135deg, hsl(48 33% 97%), hsl(77 26% 90%)); }
  .blob { position: absolute; border-radius: 50%; filter: blur(90px); opacity: .6; }
  .blob.a { background: hsl(142 30% 70%); }
  .blob.b { background: hsl(77 40% 78%); }
  .brand { font-family: Georgia, serif; letter-spacing: -.03em; }
  .serif { font-family: Georgia, "Times New Roman", serif; letter-spacing: -.035em; line-height: 1.04; font-weight: 400; }
  .muted { color: var(--muted); }
  .window { position: absolute; border-radius: 16px; overflow: hidden; background: #fff; border: 1px solid rgba(40,60,50,.12);
    box-shadow: 0 50px 90px -24px rgba(30,50,40,.42), 0 12px 28px -10px rgba(30,50,40,.22); }
  .bar { height: 32px; background: var(--accent); display: flex; align-items: center; gap: 7px; padding: 0 14px; }
  .bar i { width: 11px; height: 11px; border-radius: 50%; background: rgba(40,60,50,.22); }
  .view { overflow: hidden; }
  .view img { display: block; }
  .view.full img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
  .view.content img { width: ${(100 / (1 - SIDEBAR)).toFixed(3)}%; margin-left: -${((SIDEBAR / (1 - SIDEBAR)) * 100).toFixed(3)}%; }
  .phone { position: absolute; border: 10px solid #1f2937; border-radius: 40px; overflow: hidden; background: #1f2937;
    box-shadow: 0 40px 70px -20px rgba(30,50,40,.5); }
  .phone img { display: block; width: 100%; }
`;

const frame = (kind: "full" | "content", name: string, box: { left: number; top: number; width: number; z?: number }) => {
  const viewHeight = kind === "full" ? box.width * (720 / 1280) : box.width / CONTENT_ASPECT;
  return `<div class="window" style="left:${box.left}px;top:${box.top}px;width:${box.width}px;z-index:${box.z ?? 1}">
    <div class="bar"><i></i><i></i><i></i></div>
    <div class="view ${kind}" style="height:${viewHeight}px"><img src="${src(name)}"></div>
  </div>`;
};

const widescreen = `<!doctype html><meta charset="utf-8"><style>${css}
  html, body, .stage { width: 1920px; height: 1080px; }
  .blob.a { width: 900px; height: 900px; left: -300px; top: -380px; }
  .blob.b { width: 800px; height: 800px; right: -260px; bottom: -420px; }
</style>
<div class="stage">
  <div class="blob a"></div><div class="blob b"></div>
  <div class="brand" style="position:absolute;left:110px;top:92px;font-size:60px">renovote.</div>
  <div style="position:absolute;left:110px;top:330px;width:700px">
    <h1 class="serif" style="font-size:108px">Plan it together.<br>Show it off.</h1>
    <p class="muted" style="font-size:38px;line-height:1.35;margin-top:36px">Ideas, votes, budget and a public showcase for your renovation.</p>
  </div>
  <div class="brand muted" style="position:absolute;left:110px;bottom:88px;font-size:34px;font-style:italic">Cast your vote, shape the renovation.</div>
  ${frame("content", "vendors.png", { left: 1010, top: 96, width: 760, z: 1 })}
  ${frame("full", "showcase.png", { left: 860, top: 330, width: 1180, z: 2 })}
</div>`;

const square = `<!doctype html><meta charset="utf-8"><style>${css}
  html, body, .stage { width: 1080px; height: 1080px; }
  .blob.a { width: 700px; height: 700px; left: -260px; top: -300px; }
  .blob.b { width: 640px; height: 640px; right: -240px; bottom: -300px; }
</style>
<div class="stage">
  <div class="blob a"></div><div class="blob b"></div>
  <div class="brand" style="position:absolute;left:72px;top:64px;font-size:46px">renovote.</div>
  <div style="position:absolute;left:72px;top:150px;width:900px">
    <h1 class="serif" style="font-size:92px">Know where the<br>money goes.</h1>
    <p class="muted" style="font-size:32px;margin-top:22px">Budget by phase, vendor and category.</p>
  </div>
  ${frame("content", "budget.png", { left: 72, top: 520, width: 800, z: 1 })}
  <div class="phone" style="left:732px;top:470px;width:270px;z-index:2"><img src="${src("m-showcase.png")}"></div>
</div>`;

const widescreen2 = `<!doctype html><meta charset="utf-8"><style>${css}
  html, body, .stage { width: 1920px; height: 1080px; }
  .blob.a { width: 900px; height: 900px; left: -300px; top: -380px; }
  .blob.b { width: 800px; height: 800px; right: -260px; bottom: -420px; }
</style>
<div class="stage">
  <div class="blob a"></div><div class="blob b"></div>
  <div class="brand" style="position:absolute;left:110px;top:92px;font-size:60px">renovote.</div>
  <div style="position:absolute;left:110px;top:300px;width:720px">
    <h1 class="serif" style="font-size:98px">Every phase,<br>task and photo.</h1>
    <p class="muted" style="font-size:38px;line-height:1.35;margin-top:36px">From the first idea to the finished room, in one place.</p>
  </div>
  <div class="brand muted" style="position:absolute;left:110px;bottom:88px;font-size:34px;font-style:italic">Cast your vote, shape the renovation.</div>
  ${frame("content", "projects.png", { left: 1040, top: 70, width: 760, z: 1 })}
  ${frame("content", "tasks.png", { left: 880, top: 290, width: 1100, z: 2 })}
</div>`;

const square2 = `<!doctype html><meta charset="utf-8"><style>${css}
  html, body, .stage { width: 1080px; height: 1080px; }
  .blob.a { width: 700px; height: 700px; left: -260px; top: -300px; }
  .blob.b { width: 640px; height: 640px; right: -240px; bottom: -300px; }
</style>
<div class="stage">
  <div class="blob a"></div><div class="blob b"></div>
  <div class="brand" style="position:absolute;left:72px;top:64px;font-size:46px">renovote.</div>
  <div style="position:absolute;left:72px;top:150px;width:900px">
    <h1 class="serif" style="font-size:92px">Plan it room<br>by room.</h1>
    <p class="muted" style="font-size:32px;margin-top:22px">Click a room on the floorplan to see its ideas.</p>
  </div>
  ${frame("content", "floorplan.png", { left: 72, top: 520, width: 800, z: 1 })}
  <div class="phone" style="left:732px;top:470px;width:270px;z-index:2"><img src="${src("m-floorplan.png")}"></div>
</div>`;

await mkdir(OUT, { recursive: true });
const dir = await mkdtemp(path.join(tmpdir(), "renovote-marketing-"));
try {
  const browser = await chromium.launch();
  for (const [name, html, width, height] of [
    ["widescreen-1920x1080.png", widescreen, 1920, 1080],
    ["square-1080x1080.png", square, 1080, 1080],
    ["widescreen-2-1920x1080.png", widescreen2, 1920, 1080],
    ["square-2-1080x1080.png", square2, 1080, 1080],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const file = path.join(dir, `${name}.html`);
    await writeFile(file, html);
    await page.goto(`file://${file}`);
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    await page.screenshot({ path: path.join(OUT, name) });
    await page.close();
    console.log(`✓ ${path.relative(process.cwd(), path.join(OUT, name))} (${width}x${height})`);
  }
  await browser.close();
} finally {
  await rm(dir, { recursive: true, force: true });
}
