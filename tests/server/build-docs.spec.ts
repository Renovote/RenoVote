import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildDocs,
  buildManifest,
  classifyPageFile,
  createTarGz,
  extractLinks,
  findRawMarkup,
  loadPage,
  sourceChecksum,
  validateAsset,
  validateBody,
  validatePages,
  type SourcePage,
} from "../../scripts/build-docs";

const english = (slug: string, order: number, extra = "", body = "Hello.\n") =>
  loadPage(`${slug}.md`, `---\ntitle: "${slug}"\ndescription: "About ${slug}."\norder: ${order}\n${extra}---\n\n${body}`)!;

const translation = (slug: string, source: SourcePage, overrides: Record<string, string> = {}) => {
  const fields: Record<string, string> = {
    title: "Titolo",
    description: "Descrizione.",
    translated_from: `${slug}.md`,
    source_checksum: sourceChecksum(source.text),
    ...overrides,
  };
  const frontmatter = Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join("\n");
  return loadPage(`${slug}.it.md`, `---\n${frontmatter}\n---\n\nCiao.\n`)!;
};

const noAssets = new Set<string>();

describe("docs checksum", () => {
  it("matches the SaaS reference algorithm: 12 hex of sha256 over LF-normalised text", () => {
    // sha256("hello\n") = 5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03
    expect(sourceChecksum("hello\n")).toBe("5891b5b522d5");
    expect(sourceChecksum("a\r\nb\r\n")).toBe(sourceChecksum("a\nb\n"));
    expect(sourceChecksum("a\nb\n")).not.toBe(sourceChecksum("a\nb"));
  });
});

describe("docs page files", () => {
  it("tells English pages and translations apart by file name", () => {
    expect(classifyPageFile("projects.md")).toEqual({ slug: "projects", locale: "en" });
    expect(classifyPageFile("projects.it.md")).toEqual({ slug: "projects", locale: "it" });
    expect(classifyPageFile("notes.txt")).toBeNull();
  });
});

describe("docs page validation", () => {
  it("accepts a valid English page with a current translation", () => {
    const source = english("projects", 2);
    expect(validatePages([source, translation("projects", source)], noAssets)).toEqual([]);
  });

  it("reports a missing title, description or order", () => {
    const page = loadPage("a.md", "---\nsection: start\n---\n\nBody\n")!;
    const problems = validatePages([page], noAssets).join("\n");
    expect(problems).toContain('missing "title"');
    expect(problems).toContain('missing "description"');
    expect(problems).toContain('missing "order"');
  });

  it("reports a page with no frontmatter block", () => {
    expect(validatePages([loadPage("a.md", "Just text\n")!], noAssets).join("\n")).toContain('missing "title"');
  });

  it("rejects an order that is not an integer", () => {
    const page = loadPage("a.md", '---\ntitle: "A"\ndescription: "A."\norder: first\n---\n')!;
    expect(validatePages([page], noAssets).join("\n")).toContain('"order" must be an integer');
  });

  it("rejects duplicate orders", () => {
    const problems = validatePages([english("a", 1), english("b", 1)], noAssets);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("duplicate order 1");
  });

  it("rejects duplicate slugs", () => {
    const problems = validatePages([english("a", 1), english("a", 2)], noAssets);
    expect(problems.join("\n")).toContain('duplicate slug "a"');
  });

  it("rejects slugs that do not match the slug pattern", () => {
    for (const slug of ["Getting-Started", "getting_started", "-a", "a-", "a--b", "a b"]) {
      expect(validatePages([english(slug, 1)], noAssets).join("\n")).toContain("must match");
    }
    expect(validatePages([english("a1-b2", 1)], noAssets)).toEqual([]);
  });

  it("rejects a translation whose English source does not exist", () => {
    const orphan = translation("gone", english("gone", 1));
    expect(validatePages([orphan], noAssets).join("\n")).toContain("which does not exist");
  });

  it("rejects a translation with a wrong translated_from", () => {
    const source = english("projects", 2);
    const problems = validatePages([source, translation("projects", source, { translated_from: "other.md" })], noAssets);
    expect(problems.join("\n")).toContain('"translated_from: other.md" does not match projects.md');
  });

  it("rejects a translation with no translated_from or no source_checksum", () => {
    const source = english("projects", 2);
    const bare = loadPage("projects.it.md", '---\ntitle: "T"\ndescription: "D."\n---\n')!;
    const problems = validatePages([source, bare], noAssets).join("\n");
    expect(problems).toContain('missing "translated_from"');
    expect(problems).toContain(`Set "source_checksum: ${sourceChecksum(source.text)}"`);
  });

  it("rejects a stale translation and prints the checksum to paste", () => {
    const source = english("projects", 2);
    const stale = translation("projects", source);
    const edited = english("projects", 2, "", "Changed body.\n");
    const problems = validatePages([edited, stale], noAssets);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("has changed since this was translated");
    expect(problems[0]).toContain(sourceChecksum(edited.text));
  });

  it("treats CRLF and LF copies of the English page as the same source", () => {
    const source = english("projects", 2);
    const crlf = loadPage("projects.md", source.text.replace(/\n/g, "\r\n"))!;
    expect(validatePages([crlf, translation("projects", source)], noAssets)).toEqual([]);
  });
});

describe("docs body checks", () => {
  const context = { slugs: new Set(["projects", "billing-and-plans"]), assets: new Set(["kitchen.png"]) };

  it("accepts links to existing pages, root paths, external URLs and anchors", () => {
    const body = "[a](/docs/projects) [b](/docs/billing-and-plans#limits) [c](/pricing) [d](https://example.com/x.md) [e](#top) [f](/docs)";
    expect(validateBody("p.md", body, context)).toEqual([]);
  });

  it("rejects links to a relative .md path", () => {
    expect(validateBody("p.md", "[a](projects.md)", context).join("\n")).toContain("points at a .md file");
    expect(validateBody("p.md", "[a](./projects.it.md#x)", context).join("\n")).toContain("points at a .md file");
  });

  it("rejects a /docs/<slug> link whose slug does not exist", () => {
    const problems = validateBody("p.md", "[a](/docs/missing)", context);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('slug "missing"');
  });

  it("accepts an image that has a file in assets and rejects one that does not", () => {
    expect(validateBody("p.md", "![Kitchen](/docs-assets/kitchen.png)", context)).toEqual([]);
    expect(validateBody("p.md", "![Bath](/docs-assets/bath.png)", context).join("\n")).toContain("has no file in docs-site/assets");
  });

  it("rejects an image that is not under /docs-assets/", () => {
    expect(validateBody("p.md", "![x](kitchen.png)", context).join("\n")).toContain("/docs-assets/<name>.<ext>");
    expect(validateBody("p.md", "![x](https://example.com/a.png)", context).join("\n")).toContain("/docs-assets/<name>.<ext>");
  });

  it("checks reference-style link definitions", () => {
    expect(validateBody("p.md", "[a][1]\n\n[1]: /docs/nowhere", context).join("\n")).toContain('slug "nowhere"');
  });

  it("ignores links and markup inside code", () => {
    const body = "`[a](x.md)` and `<div>`\n\n```html\n<div>[b](y.md)</div>\n```\n";
    expect(validateBody("p.md", body, context)).toEqual([]);
    expect(extractLinks(body)).toEqual([]);
  });

  it("rejects raw HTML and MDX", () => {
    for (const body of ["<div>x</div>", "text <br/> text", "<img src=\"a.png\">", "<!-- note -->", "import X from './x'\n", "export const a = 1\n", "<Callout>hi</Callout>"]) {
      expect(validateBody("p.md", body, context).length, body).toBeGreaterThan(0);
    }
  });

  it("allows Markdown autolinks and comparison signs", () => {
    expect(findRawMarkup("See <https://example.com> and a < b > c.")).toEqual([]);
  });
});

describe("docs asset validation", () => {
  const asset = (name: string, size = 10, text = "x") => ({ name, size, content: new TextEncoder().encode(text) });

  it("accepts png, jpg, webp and svg up to 1 MB", () => {
    for (const name of ["a.png", "a.jpg", "a.webp", "a.svg"]) expect(validateAsset(asset(name))).toEqual([]);
    expect(validateAsset(asset("a.png", 1024 * 1024))).toEqual([]);
  });

  it("rejects an asset over 1 MB", () => {
    expect(validateAsset(asset("a.png", 1024 * 1024 + 1)).join("\n")).toContain("over the");
  });

  it("rejects other file types", () => {
    for (const name of ["a.gif", "a.pdf", "a.jpeg", "a.png.exe", "noextension"]) {
      expect(validateAsset(asset(name)).join("\n"), name).toContain("is not allowed");
    }
  });

  it("rejects names that cannot be written in a Markdown link", () => {
    expect(validateAsset(asset("my photo.png")).join("\n")).toContain("name may only use");
  });

  it("rejects SVG files with scripts or event handlers", () => {
    expect(validateAsset(asset("a.svg", 10, "<svg><script>alert(1)</script></svg>"))).toHaveLength(1);
    expect(validateAsset(asset("a.svg", 10, '<svg onload="x()"></svg>'))).toHaveLength(1);
  });
});

describe("docs manifest", () => {
  const meta = { version: "2026-10-06", builtFrom: "abc123", generatedAt: "2026-10-06T21:00:00Z" };

  it("sorts pages by order and adds translations only where they exist", () => {
    const second = english("second", 2, 'section: guides\n');
    const first = english("first", 1);
    const manifest = buildManifest([second, first, translation("second", second)], meta);

    expect(manifest.schema).toBe(1);
    expect(manifest.defaultLocale).toBe("en");
    expect(manifest.locales).toEqual(["en", "it"]);
    expect(manifest.pages.map((page) => page.slug)).toEqual(["first", "second"]);
    expect(manifest.pages[0].files).toEqual({ en: "pages/first.md" });
    expect(manifest.pages[0]).not.toHaveProperty("section");
    expect(manifest.pages[1].section).toBe("guides");
    expect(manifest.pages[1].files).toEqual({ en: "pages/second.md", it: "pages/second.it.md" });
    expect(manifest.pages[1].title).toEqual({ en: "second", it: "Titolo" });
  });

  it("lists only the locales that have a page", () => {
    expect(buildManifest([english("a", 1)], meta).locales).toEqual(["en"]);
  });
});

describe("docs archive", () => {
  const tempDirs: string[] = [];
  afterEach(() => {
    while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
  });

  function workspace(pages: Record<string, string>, assets: Record<string, string> = {}) {
    const root = mkdtempSync(join(tmpdir(), "build-docs-"));
    tempDirs.push(root);
    mkdirSync(join(root, "src", "pages"), { recursive: true });
    mkdirSync(join(root, "src", "assets"), { recursive: true });
    for (const [name, text] of Object.entries(pages)) writeFileSync(join(root, "src", "pages", name), text);
    for (const [name, text] of Object.entries(assets)) writeFileSync(join(root, "src", "assets", name), text);
    return { sourceDir: join(root, "src"), outDir: join(root, "out") };
  }

  it("writes the archive layout and a tarball with regular files only", () => {
    const source = english("projects", 1, "", "![K](/docs-assets/k.svg)\n");
    const dirs = workspace({ "projects.md": source.text, "projects.it.md": translation("projects", source).text }, { "k.svg": "<svg/>" });
    const result = buildDocs({ ...dirs, version: "2026-10-06", builtFrom: "abc", now: new Date("2026-10-06T21:00:00.123Z") });

    expect(result.problems).toEqual([]);
    expect(result.manifest?.generatedAt).toBe("2026-10-06T21:00:00Z");
    expect(JSON.parse(readFileSync(join(dirs.outDir, "manifest.json"), "utf8")).pages[0].slug).toBe("projects");
    expect(readFileSync(join(dirs.outDir, "pages", "projects.md"), "utf8")).toBe(source.text);

    const tar = gunzipSync(readFileSync(join(dirs.outDir, "renovote-docs.tar.gz")));
    const names: string[] = [];
    for (let offset = 0; offset + 512 <= tar.length && tar[offset] !== 0; ) {
      const header = tar.subarray(offset, offset + 512);
      names.push(new TextDecoder().decode(header.subarray(0, header.indexOf(0))));
      expect(String.fromCharCode(header[156])).toBe("0");
      offset += 512 + Math.ceil(parseInt(new TextDecoder().decode(header.subarray(124, 135)), 8) / 512) * 512;
    }
    expect(names).toEqual(["manifest.json", "pages/projects.it.md", "pages/projects.md", "assets/k.svg"]);
  });

  it("produces the same archive bytes for the same input", () => {
    const files = [{ path: "a.txt", content: new TextEncoder().encode("hello") }];
    expect(Buffer.from(createTarGz(files)).equals(Buffer.from(createTarGz(files)))).toBe(true);
  });

  it("writes nothing and reports problems when validation fails", () => {
    const dirs = workspace({ "bad.md": "---\ntitle: x\n---\n" });
    const result = buildDocs({ ...dirs, version: "v", builtFrom: "abc" });
    expect(result.problems.length).toBeGreaterThan(0);
    expect(() => readFileSync(join(dirs.outDir, "manifest.json"))).toThrow();
  });

  it("rejects a non-markdown file in pages and an oversized or wrongly typed asset", () => {
    const source = english("a", 1);
    const dirs = workspace({ "a.md": source.text, "notes.txt": "x" }, { "big.png": "x".repeat(1024 * 1024 + 1), "a.gif": "x" });
    const problems = buildDocs({ ...dirs, version: "v", builtFrom: "abc" }).problems.join("\n");
    expect(problems).toContain("only .md files belong in pages/");
    expect(problems).toContain("big.png");
    expect(problems).toContain("a.gif");
  });
});
