// Renders 6-second animated clips of the real web screens, 30fps:
//
//   web     16:9, 1280x720  -> dist/showcase/clip-web.{mp4,webm}
//   mobile  9:16, 1080x1920 -> dist/showcase/clip-mobile.{mp4,webm}
//
//   bun scripts/showcase-clip.ts [web|mobile|all]     (default: all)
//
// Both show the same desktop-window screenshots; only the canvas changes.
// Needs dist/showcase/screenshots/ (run scripts/showcase-capture.ts first).
// Every animation is driven by explicit timestamps and stepped frame by frame,
// so timing is exact regardless of how fast the machine renders. Encoding uses
// ffmpeg from PATH (brew install ffmpeg) for MP4 + WebM; without it, falls back
// to the build that ships with Playwright, which can only write VP8 WebM.
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

type Format = "web" | "mobile";

const FPS = 30;
const DURATION = 6; // seconds
const SHOTS = path.resolve("dist/showcase/screenshots");
const OUT_DIR = path.resolve("dist/showcase");

const SCENES = [
  { img: "showcase.png", title: "Share the progress", sub: "Publish a showcase that friends and family can follow." },
  { img: "ideas.png", title: "Decide together", sub: "Collect ideas, then let everyone vote." },
  { img: "budget.png", title: "Know where the money goes", sub: "Estimated, actual and remaining spend by phase." },
  { img: "tasks.png", title: "Track the work", sub: "Tasks, photos and costs in one place." },
];
// Scene i starts at STARTS[i] seconds; each is on screen ~1.7s and overlaps the
// next one's entrance. The last scene fades out at the end so the clip loops.
const STARTS = [0, 1.45, 2.9, 4.35];
const ENTER = 0.5;
const EXIT = 0.45;

const CANVAS: Record<Format, { width: number; height: number }> = {
  web: { width: 1280, height: 720 },
  mobile: { width: 1080, height: 1920 },
};

for (const scene of SCENES) {
  if (!existsSync(path.join(SHOTS, scene.img))) {
    throw new Error(`Missing ${scene.img}; run: bun scripts/showcase-capture.ts`);
  }
}

function findFfmpeg(): { bin: string; full: boolean } {
  const onPath = spawnSync("sh", ["-c", "command -v ffmpeg"], { encoding: "utf8" }).stdout.trim();
  if (onPath) return { bin: onPath, full: true };
  const dir = path.join(homedir(), "Library/Caches/ms-playwright");
  const bundled = ["ffmpeg-mac", "ffmpeg-linux"].flatMap((name) =>
    spawnSync("sh", ["-c", `ls ${dir}/ffmpeg-*/${name} 2>/dev/null | tail -1`], { encoding: "utf8" }).stdout.trim().split("\n"),
  ).find(Boolean);
  if (!bundled) throw new Error("ffmpeg not found; run: brew install ffmpeg");
  return { bin: bundled, full: false };
}
const ffmpeg = findFfmpeg();

const SHARED_CSS = `
  :root { --bg: hsl(48 33% 97%); --fg: hsl(140 20% 18%); --muted: hsl(140 8% 40%); --primary: hsl(142 22% 24%); --accent: hsl(77 26% 88%); }
  * { box-sizing: border-box; margin: 0; }
  html, body { overflow: hidden; background: var(--bg); font-family: system-ui, -apple-system, sans-serif; }
  .stage { position: relative; overflow: hidden; background: linear-gradient(135deg, hsl(48 33% 97%), hsl(77 26% 90%)); }
  .blob { position: absolute; border-radius: 50%; filter: blur(80px); opacity: .55; }
  .blob.a { background: hsl(142 30% 70%); }
  .blob.b { background: hsl(77 40% 78%); }
  .brand { position: absolute; font-family: Georgia, serif; letter-spacing: -.03em; color: var(--fg); }
  .scene { position: absolute; opacity: 0; will-change: transform, opacity; }
  .window { border-radius: 12px; overflow: hidden; background: #fff; border: 1px solid rgba(40,60,50,.12);
    box-shadow: 0 30px 60px -18px rgba(30,50,40,.38), 0 8px 20px -8px rgba(30,50,40,.2); }
  .bar { height: 28px; background: var(--accent); display: flex; align-items: center; gap: 6px; padding: 0 12px; }
  .bar i { width: 10px; height: 10px; border-radius: 50%; background: rgba(40,60,50,.22); }
  .view { width: 1000px; height: 562px; overflow: hidden; }
  .view img { width: 1000px; height: 562px; object-fit: cover; object-position: top; display: block; transform-origin: 50% 40%; }
`;

function buildHtml(format: Format): string {
  const { width, height } = CANVAS[format];
  const images = SCENES.map((s) => `<div class="scene"><div class="window"><div class="bar"><i></i><i></i><i></i></div><div class="view"><img src="file://${path.join(SHOTS, s.img)}"></div></div></div>`).join("\n");

  if (format === "web") {
    return `<!doctype html><meta charset="utf-8"><style>${SHARED_CSS}
  html, body, .stage { width: ${width}px; height: ${height}px; }
  .blob.a { width: 520px; height: 520px; left: -140px; top: -160px; }
  .blob.b { width: 460px; height: 460px; right: -120px; bottom: -180px; }
  .brand { left: 40px; top: 26px; font-size: 26px; }
  .scene { left: 140px; top: 62px; width: 1000px; }
  .caption { position: absolute; left: 0; right: 0; bottom: 34px; text-align: center; opacity: 0; }
  .caption span { display: inline-block; background: var(--primary); color: var(--bg); padding: 10px 26px; border-radius: 999px;
    font: 600 21px system-ui, sans-serif; letter-spacing: -.01em; box-shadow: 0 10px 24px -10px rgba(30,50,40,.5); }
  .indicators { position: absolute; right: 40px; bottom: 46px; display: flex; gap: 8px; }
  .indicators i { width: 9px; height: 9px; border-radius: 50%; background: var(--primary); opacity: .22; }
</style>
<div class="stage">
  <div class="blob a"></div><div class="blob b"></div>
  <div class="brand">renovote.</div>
  ${images}
  ${SCENES.map((s) => `<div class="caption"><span>${s.title}</span></div>`).join("\n")}
  <div class="indicators">${SCENES.map(() => "<i></i>").join("")}</div>
</div>`;
  }

  return `<!doctype html><meta charset="utf-8"><style>${SHARED_CSS}
  html, body, .stage { width: ${width}px; height: ${height}px; }
  .blob.a { width: 900px; height: 900px; left: -380px; top: -300px; }
  .blob.b { width: 860px; height: 860px; right: -360px; bottom: -320px; }
  .brand { left: 0; right: 0; top: 96px; text-align: center; font-size: 60px; }
  .scene { left: 40px; top: 640px; width: 1000px; }
  .headline { position: absolute; left: 70px; right: 70px; top: 230px; text-align: center; opacity: 0; }
  .headline h2 { font: 400 92px/1.04 Georgia, serif; letter-spacing: -.035em; color: var(--fg); margin-bottom: 26px; }
  .headline p { font: 400 40px/1.35 system-ui, sans-serif; color: var(--muted); }
  .list { position: absolute; left: 110px; right: 110px; top: 1330px; }
  .row { display: flex; align-items: baseline; gap: 28px; padding: 18px 0; border-bottom: 2px solid rgba(40,60,50,.12); opacity: .3; }
  .row b { font: 400 36px Georgia, serif; color: var(--primary); width: 54px; }
  .row span { font: 600 42px system-ui, sans-serif; letter-spacing: -.02em; color: var(--fg); }
  .tagline { position: absolute; left: 0; right: 0; bottom: 96px; text-align: center; font: 400 36px Georgia, serif; font-style: italic; color: var(--muted); }
</style>
<div class="stage">
  <div class="blob a"></div><div class="blob b"></div>
  <div class="brand">renovote.</div>
  ${SCENES.map((s) => `<div class="headline"><h2>${s.title}</h2><p>${s.sub}</p></div>`).join("\n")}
  ${images}
  <div class="list">${SCENES.map((s, i) => `<div class="row"><b>0${i + 1}</b><span>${s.title}</span></div>`).join("")}</div>
  <div class="tagline">Cast your vote, shape the renovation.</div>
</div>`;
}

async function renderFormat(format: Format): Promise<void> {
  const { width, height } = CANVAS[format];
  const dir = await mkdtemp(path.join(tmpdir(), `renovote-clip-${format}-`));
  try {
    const pagePath = path.join(dir, "stage.html");
    await writeFile(pagePath, buildHtml(format));

    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.goto(`file://${pagePath}`);
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));

    // Build every animation up front (paused), keyed to absolute timestamps.
    await page.evaluate(
      ({ starts, enter, exit, total, move, restOpacity, blobTravel }) => {
        const ease = "cubic-bezier(.2,.7,.2,1)";
        const scenes = [...document.querySelectorAll<HTMLElement>(".scene")];
        const captions = [...document.querySelectorAll<HTMLElement>(".caption, .headline")];
        const indicators = [...document.querySelectorAll<HTMLElement>(".indicators i, .list .row")];
        const hold = (i: number) => (i === starts.length - 1 ? total - starts[i] : starts[i + 1] - starts[i] + 0.25);
        const timeline = (el: HTMLElement, i: number, dist: number, scaleIn: number, scaleOut: number) => {
          const len = hold(i);
          const shown = { opacity: 1, transform: "none" };
          el.animate(
            [
              { opacity: 0, transform: `translateY(${dist}px) scale(${scaleIn})`, offset: 0, easing: ease },
              { ...shown, offset: enter / len },
              { ...shown, offset: (len - exit) / len, easing: "ease-in" },
              { opacity: 0, transform: `translateY(${-dist * 0.7}px) scale(${scaleOut})`, offset: 1 },
            ],
            { delay: starts[i] * 1000, duration: len * 1000, fill: "both" },
          ).pause();
        };
        scenes.forEach((el, i) => {
          timeline(el, i, move, 0.955, 1.025);
          el.querySelector("img")!.animate([{ transform: "scale(1)" }, { transform: "scale(1.045)" }], {
            delay: starts[i] * 1000, duration: hold(i) * 1000, fill: "both", easing: "linear",
          }).pause();
        });
        captions.forEach((el, i) => timeline(el, i, move * 0.4, 0.96, 1));
        indicators.forEach((el, i) => {
          const len = hold(i);
          el.animate(
            [{ opacity: restOpacity }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: restOpacity }],
            { delay: starts[i] * 1000, duration: len * 1000, fill: "both" },
          ).pause();
        });
        document.querySelectorAll<HTMLElement>(".blob").forEach((el, i) => {
          el.animate(
            [{ transform: "translate(0,0)" }, { transform: `translate(${i ? -blobTravel : blobTravel}px, ${i ? -blobTravel * 0.5 : blobTravel * 0.6}px)` }],
            { duration: total * 1000, fill: "both", easing: "ease-in-out" },
          ).pause();
        });
      },
      {
        starts: STARTS, enter: ENTER, exit: EXIT, total: DURATION,
        move: format === "web" ? 44 : 70,
        restOpacity: format === "web" ? 0.22 : 0.3,
        blobTravel: format === "web" ? 80 : 140,
      },
    );

    const frames: Buffer[] = [];
    for (let frame = 0; frame < FPS * DURATION; frame++) {
      const ms = (frame / FPS) * 1000;
      await page.evaluate((t) => document.getAnimations().forEach((a) => { a.currentTime = t; }), ms);
      frames.push(await page.screenshot({ type: "jpeg", quality: 100 }));
    }
    await browser.close();

    // Frames go in as one concatenated JPEG stream (ffmpeg's image2pipe), which
    // works with both the full and the Playwright-bundled build.
    const input = ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "pipe:0"];
    // JPEG frames are full-range; convert to the standard limited range players expect.
    const RANGE = "scale=in_range=pc:out_range=tv,format=yuv420p";
    const base = path.join(OUT_DIR, `clip-${format}`);
    const outputs = ffmpeg.full
      ? [
          ["-c:v", "libx264", "-preset", "slow", "-crf", "14", "-vf", RANGE, "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", `${base}.mp4`],
          ["-c:v", "libvpx-vp9", "-crf", "24", "-b:v", "0", "-vf", RANGE, "-pix_fmt", "yuv420p", "-an", `${base}.webm`],
        ]
      : [["-c:v", "libvpx", "-b:v", "10M", "-crf", "8", "-pix_fmt", "yuv420p", "-auto-alt-ref", "0", `${base}.webm`]];
    const encode = spawnSync(ffmpeg.bin, [...input, ...outputs.flat()], {
      input: Buffer.concat(frames), stdio: ["pipe", "inherit", "inherit"], maxBuffer: 1 << 30,
    });
    if (encode.status !== 0) throw new Error(`ffmpeg failed (${encode.status})`);
    for (const out of outputs) console.log(`✓ ${path.relative(process.cwd(), out.at(-1)!)} (${DURATION}s, ${width}x${height}, ${FPS}fps)`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const arg = process.argv[2] ?? "all";
if (!["web", "mobile", "all"].includes(arg)) {
  console.error("Usage: bun scripts/showcase-clip.ts [web|mobile|all]");
  process.exit(2);
}
for (const format of (arg === "all" ? ["web", "mobile"] : [arg]) as Format[]) {
  await renderFormat(format);
}
