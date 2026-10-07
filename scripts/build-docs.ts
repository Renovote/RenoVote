// Builds the product-docs bundle the RenoVote marketing site renders at /docs.
//
//   bun scripts/build-docs.ts [--tag 2026-10-05]      (or: bun run build:docs)
//
// Reads docs-site/pages and docs-site/assets, validates them against the docs
// bundle contract (schema 1), writes dist-docs/ in the archive layout
//
//   manifest.json
//   pages/<slug>.md  pages/<slug>.<locale>.md
//   assets/<name>.<ext>
//
// and packs it as dist-docs/renovote-docs.tar.gz. Any validation problem is
// printed and the script exits non-zero, so a bad page fails the release rather
// than shipping. Used by .github/workflows/release-worker.yml (--tag = the
// release tag) and .github/workflows/release-docs.yml (the rolling `docs`
// release, no tag: the version is today's UTC date).
//
// docs/ holds internal documents and is deliberately never read here.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const SCHEMA = 1;
export const DEFAULT_LOCALE = "en";
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const ASSET_EXTENSIONS = ["png", "jpg", "webp", "svg"];
export const MAX_ASSET_BYTES = 1024 * 1024;
const ASSET_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const TRANSLATION_FILE = /^(.+)\.([a-z]{2})\.md$/;
const SOURCE_DIR = "docs-site";
const OUT_DIR = "dist-docs";
const ARCHIVE_NAME = "renovote-docs.tar.gz";

export type Frontmatter = Record<string, string>;

export interface SourcePage {
  /** File name inside docs-site/pages, e.g. "getting-started.it.md". */
  file: string;
  slug: string;
  locale: string;
  text: string;
  fields: Frontmatter;
  body: string;
}

export interface SourceAsset {
  name: string;
  size: number;
  content: Uint8Array;
}

export interface ManifestPage {
  slug: string;
  order: number;
  section?: string;
  title: Record<string, string>;
  description: Record<string, string>;
  files: Record<string, string>;
}

export interface Manifest {
  schema: number;
  version: string;
  builtFrom: string;
  generatedAt: string;
  defaultLocale: string;
  locales: string[];
  pages: ManifestPage[];
}

// --- frontmatter and checksum ------------------------------------------

/**
 * Frontmatter and body of a page. The fields are read the same way as the
 * SaaS repo's scripts/check-translations.mjs (single-line `key: value`, one
 * pair of surrounding quotes dropped), so a file both repos read is read the
 * same in both.
 */
export function parseFrontmatter(text: string): { fields: Frontmatter | null; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return { fields: null, body: text };
  const fields: Frontmatter = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z_][\w-]*):\s*(.*?)\s*$/.exec(line);
    if (pair) fields[pair[1]] = pair[2].replace(/^["']|["']$/g, "");
  }
  return { fields, body: text.slice(match[0].length) };
}

/**
 * First 12 hex characters of the sha256 of the English file's text with CRLF
 * normalised to LF. Must stay identical to checksum() in the SaaS repo's
 * scripts/check-translations.mjs, since translators record this value there.
 */
export function sourceChecksum(text: string): string {
  return createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex").slice(0, 12);
}

// --- page body checks --------------------------------------------------

/** The body with fenced and inline code blanked out, keeping line numbers. */
function withoutCode(body: string): string {
  let inFence = false;
  return body
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return "";
      }
      return inFence ? "" : line.replace(/`[^`]*`/g, "");
    })
    .join("\n");
}

/** Raw HTML (tags, comments) and MDX (import/export, JSX components). */
export function findRawMarkup(body: string): string[] {
  const problems: string[] = [];
  for (const line of withoutCode(body).split("\n")) {
    if (/^\s*(import|export)\s.+/.test(line)) problems.push(`MDX import/export: "${line.trim()}"`);
    if (/<!--/.test(line)) problems.push(`HTML comment: "${line.trim()}"`);
    // <https://example.com> is a Markdown autolink, not a tag.
    for (const tag of line.match(/<\/?[A-Za-z][\w:-]*(\s[^>]*)?\/?>/g) ?? []) {
      problems.push(`raw HTML or MDX tag: "${tag}"`);
    }
  }
  return problems;
}

export interface BodyLink {
  kind: "link" | "image";
  target: string;
}

/** Inline links, images and reference definitions, outside code. */
export function extractLinks(body: string): BodyLink[] {
  const links: BodyLink[] = [];
  const text = withoutCode(body);
  for (const match of text.matchAll(/(!?)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g)) {
    links.push({ kind: match[1] ? "image" : "link", target: match[2] });
  }
  for (const match of text.matchAll(/^\s*\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/gm)) {
    links.push({ kind: "link", target: match[1] });
  }
  return links;
}

export interface BodyContext {
  /** English slugs of every page in the bundle. */
  slugs: ReadonlySet<string>;
  /** File names present in assets/. */
  assets: ReadonlySet<string>;
}

const hasScheme = (target: string) => /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//");

/** Problems with one page's body, each prefixed with the file name. */
export function validateBody(file: string, body: string, context: BodyContext): string[] {
  const problems: string[] = [];
  for (const issue of findRawMarkup(body)) problems.push(`${file}: ${issue}. Raw HTML and MDX are not allowed`);

  for (const { kind, target } of extractLinks(body)) {
    const path = target.split(/[?#]/)[0];
    if (kind === "image") {
      const asset = /^\/docs-assets\/([^/]+)$/.exec(path);
      if (!asset) {
        problems.push(`${file}: image "${target}" must be written as /docs-assets/<name>.<ext>`);
      } else if (!context.assets.has(asset[1])) {
        problems.push(`${file}: image "${target}" has no file in docs-site/assets (${asset[1]})`);
      }
      continue;
    }
    if (hasScheme(target)) continue;
    if (/\.md$/i.test(path)) {
      problems.push(`${file}: link "${target}" points at a .md file. Link to another page as /docs/<slug>`);
      continue;
    }
    const docs = /^\/docs\/([^/]*)\/?$/.exec(path);
    if (docs && docs[1] && !context.slugs.has(docs[1])) {
      problems.push(`${file}: link "${target}" points at a page that does not exist (slug "${docs[1]}")`);
    }
  }
  return problems;
}

// --- page set checks ---------------------------------------------------

/** Splits a file name into slug and locale; null when it is not a page file. */
export function classifyPageFile(file: string): { slug: string; locale: string } | null {
  if (!file.endsWith(".md")) return null;
  const translation = TRANSLATION_FILE.exec(file);
  if (translation) return { slug: translation[1], locale: translation[2] };
  return { slug: file.slice(0, -".md".length), locale: DEFAULT_LOCALE };
}

export function loadPage(file: string, text: string): SourcePage | null {
  const parts = classifyPageFile(file);
  if (!parts) return null;
  const { fields, body } = parseFrontmatter(text);
  return { file, ...parts, text, fields: fields ?? {}, body };
}

/** Everything wrong with the set of pages, as one message per problem. */
export function validatePages(pages: SourcePage[], assets: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const english = pages.filter((page) => page.locale === DEFAULT_LOCALE);
  const slugs = new Set(english.map((page) => page.slug));

  const seenSlugs = new Set<string>();
  const seenOrders = new Map<number, string>();
  for (const page of english) {
    if (!SLUG_PATTERN.test(page.slug)) {
      problems.push(`${page.file}: slug "${page.slug}" must match ${SLUG_PATTERN}`);
    }
    if (seenSlugs.has(page.slug)) problems.push(`${page.file}: duplicate slug "${page.slug}"`);
    seenSlugs.add(page.slug);

    for (const key of ["title", "description"]) {
      if (!page.fields[key]) problems.push(`${page.file}: missing "${key}" in frontmatter`);
    }
    if (!page.fields.order) {
      problems.push(`${page.file}: missing "order" in frontmatter`);
    } else if (!/^-?\d+$/.test(page.fields.order)) {
      problems.push(`${page.file}: "order" must be an integer, got "${page.fields.order}"`);
    } else {
      const order = Number(page.fields.order);
      const other = seenOrders.get(order);
      if (other) problems.push(`${page.file}: duplicate order ${order}, already used by ${other}`);
      else seenOrders.set(order, page.file);
    }
  }

  for (const page of pages.filter((candidate) => candidate.locale !== DEFAULT_LOCALE)) {
    const sourceFile = `${page.slug}.md`;
    const source = english.find((candidate) => candidate.slug === page.slug);
    if (!source) {
      problems.push(`${page.file}: translates ${sourceFile}, which does not exist`);
      continue;
    }
    for (const key of ["title", "description"]) {
      if (!page.fields[key]) problems.push(`${page.file}: missing "${key}" in frontmatter`);
    }
    const current = sourceChecksum(source.text);
    if (!page.fields.translated_from) {
      problems.push(`${page.file}: missing "translated_from". Set "translated_from: ${sourceFile}"`);
    } else if (page.fields.translated_from !== sourceFile) {
      problems.push(`${page.file}: "translated_from: ${page.fields.translated_from}" does not match ${sourceFile}`);
    }
    if (!page.fields.source_checksum) {
      problems.push(`${page.file}: missing "source_checksum". Set "source_checksum: ${current}"`);
    } else if (page.fields.source_checksum !== current) {
      problems.push(
        `${page.file}: ${sourceFile} has changed since this was translated ` +
          `(recorded ${page.fields.source_checksum}, current ${current}). ` +
          `Update the translation, then set "source_checksum: ${current}"`,
      );
    }
  }

  for (const page of pages) problems.push(...validateBody(page.file, page.body, { slugs, assets }));
  return problems;
}

/** Problems with one asset, as one message per problem. */
export function validateAsset(asset: SourceAsset): string[] {
  const problems: string[] = [];
  const extension = asset.name.includes(".") ? asset.name.split(".").pop()! : "";
  if (!ASSET_NAME.test(asset.name)) {
    problems.push(`assets/${asset.name}: name may only use letters, digits, ".", "_" and "-"`);
  }
  if (!ASSET_EXTENSIONS.includes(extension)) {
    problems.push(`assets/${asset.name}: type ".${extension}" is not allowed (use ${ASSET_EXTENSIONS.join(", ")})`);
  }
  if (asset.size > MAX_ASSET_BYTES) {
    problems.push(`assets/${asset.name}: ${asset.size} bytes is over the ${MAX_ASSET_BYTES} byte (1 MB) limit`);
  }
  if (extension === "svg") {
    const svg = new TextDecoder().decode(asset.content);
    if (/<script[\s>]/i.test(svg) || /\son[a-z]+\s*=/i.test(svg) || /javascript:/i.test(svg)) {
      problems.push(`assets/${asset.name}: SVG must not contain scripts or event handlers`);
    }
  }
  return problems;
}

// --- manifest ----------------------------------------------------------

export function buildManifest(
  pages: SourcePage[],
  meta: { version: string; builtFrom: string; generatedAt: string },
): Manifest {
  const locales = [DEFAULT_LOCALE, ...[...new Set(pages.map((page) => page.locale))].filter((l) => l !== DEFAULT_LOCALE).sort()];
  const entries: ManifestPage[] = pages
    .filter((page) => page.locale === DEFAULT_LOCALE)
    .map((source) => {
      const entry: ManifestPage = {
        slug: source.slug,
        order: Number(source.fields.order),
        ...(source.fields.section ? { section: source.fields.section } : {}),
        title: {},
        description: {},
        files: {},
      };
      for (const locale of locales) {
        const page = pages.find((candidate) => candidate.slug === source.slug && candidate.locale === locale);
        if (!page) continue;
        entry.title[locale] = page.fields.title;
        entry.description[locale] = page.fields.description;
        entry.files[locale] = `pages/${page.file}`;
      }
      return entry;
    })
    .sort((a, b) => a.order - b.order);
  return { schema: SCHEMA, ...meta, defaultLocale: DEFAULT_LOCALE, locales, pages: entries };
}

// --- archive -----------------------------------------------------------

/** One USTAR header block for a regular file. Fixed owner and mtime, so the same input gives the same bytes. */
function tarHeader(path: string, size: number): Uint8Array {
  const name = new TextEncoder().encode(path);
  if (name.length > 100) throw new Error(`Path too long for the archive: ${path}`);
  const block = new Uint8Array(512);
  const put = (offset: number, value: string | Uint8Array) => {
    block.set(typeof value === "string" ? new TextEncoder().encode(value) : value, offset);
  };
  const octal = (value: number, width: number) => value.toString(8).padStart(width - 1, "0");
  put(0, name);
  put(100, octal(0o644, 8));
  put(108, octal(0, 8));
  put(116, octal(0, 8));
  put(124, octal(size, 12));
  put(136, octal(0, 12));
  put(148, "        ");
  put(156, "0");
  put(257, "ustar\0");
  put(263, "00");
  const sum = block.reduce((total, byte) => total + byte, 0);
  put(148, `${sum.toString(8).padStart(6, "0")}\0 `);
  return block;
}

/** A gzipped USTAR archive of regular files only (no directory entries), in the given order. */
export function createTarGz(files: Array<{ path: string; content: Uint8Array }>): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (const file of files) {
    chunks.push(tarHeader(file.path, file.content.length), file.content);
    const padding = (512 - (file.content.length % 512)) % 512;
    if (padding) chunks.push(new Uint8Array(padding));
  }
  chunks.push(new Uint8Array(1024));
  return gzipSync(Buffer.concat(chunks));
}

// --- build -------------------------------------------------------------

function readSource(sourceDir: string): { pages: SourcePage[]; assets: SourceAsset[]; problems: string[] } {
  const problems: string[] = [];
  const pages: SourcePage[] = [];
  const pagesDir = join(sourceDir, "pages");
  if (!existsSync(pagesDir)) problems.push(`${pagesDir} does not exist`);
  else {
    for (const file of readdirSync(pagesDir).filter((name) => !name.startsWith(".")).sort()) {
      const page = loadPage(file, readFileSync(join(pagesDir, file), "utf8"));
      if (page) pages.push(page);
      else problems.push(`pages/${file}: only .md files belong in pages/`);
    }
    if (pages.length === 0) problems.push("docs-site/pages has no pages");
  }

  const assets: SourceAsset[] = [];
  const assetsDir = join(sourceDir, "assets");
  if (existsSync(assetsDir)) {
    for (const name of readdirSync(assetsDir).filter((entry) => !entry.startsWith(".")).sort()) {
      const content = readFileSync(join(assetsDir, name));
      assets.push({ name, size: statSync(join(assetsDir, name)).size, content });
    }
  }
  return { pages, assets, problems };
}

export interface BuildOptions {
  sourceDir?: string;
  outDir?: string;
  version: string;
  builtFrom: string;
  now?: Date;
}

/** Validates and builds the bundle; returns the problems instead of writing anything when there are any. */
export function buildDocs(options: BuildOptions): { problems: string[]; manifest?: Manifest } {
  const sourceDir = options.sourceDir ?? SOURCE_DIR;
  const outDir = options.outDir ?? OUT_DIR;
  const { pages, assets, problems } = readSource(sourceDir);
  problems.push(...validatePages(pages, new Set(assets.map((asset) => asset.name))));
  for (const asset of assets) problems.push(...validateAsset(asset));
  if (problems.length) return { problems };

  const manifest = buildManifest(pages, {
    version: options.version,
    builtFrom: options.builtFrom,
    generatedAt: (options.now ?? new Date()).toISOString().replace(/\.\d{3}Z$/, "Z"),
  });

  const files: Array<{ path: string; content: Uint8Array }> = [
    { path: "manifest.json", content: new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`) },
    // Pages are copied as written, so the translation checksums stay valid for the consumer.
    ...pages.map((page) => ({ path: `pages/${page.file}`, content: new TextEncoder().encode(page.text) })),
    ...assets.map((asset) => ({ path: `assets/${asset.name}`, content: asset.content })),
  ];
  rmSync(outDir, { recursive: true, force: true });
  for (const file of files) {
    mkdirSync(join(outDir, file.path, ".."), { recursive: true });
    writeFileSync(join(outDir, file.path), file.content);
  }
  writeFileSync(join(outDir, ARCHIVE_NAME), createTarGz(files));
  return { problems: [], manifest };
}

function currentSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  const result = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git rev-parse HEAD failed: ${result.stderr}`);
  return result.stdout.trim();
}

// --- CLI ---------------------------------------------------------------

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = arg("tag") ?? new Date().toISOString().slice(0, 10);
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(version)) {
    console.error(`Invalid --tag "${version}".`);
    process.exit(2);
  }

  const { problems, manifest } = buildDocs({ version, builtFrom: currentSha() });
  if (problems.length || !manifest) {
    console.error(`${problems.length} problem(s) in ${SOURCE_DIR}:\n`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`Built ${OUT_DIR}/${ARCHIVE_NAME}: ${manifest.pages.length} page(s), locales ${manifest.locales.join(", ")}, version ${manifest.version}.`);
}
