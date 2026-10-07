# Product docs (docs-site)

The pages here are the help documentation customers read at **/docs** on the
RenoVote website. They are not the internal documents in `docs/`, and nothing
in `docs/` is ever published.

Write for people using RenoVote, not about internals. Describe what someone
sees and can do. Leave out how it is built, how it is hosted or deployed, and
anything about secrets, keys, tokens or internal systems. If you are not sure a
feature exists or how it behaves, check the app first, or leave it out.

## Layout

```
docs-site/
  pages/<slug>.md          English page (the source)
  pages/<slug>.<locale>.md translation, e.g. getting-started.it.md
  assets/<name>.<ext>      images used by pages
```

The slug is the English file name without `.md`: lowercase letters and digits
in groups joined by single hyphens (`billing-and-plans`).

## Frontmatter

Single-line `key: value` pairs between `---` lines. Keep values on one line.

English pages:

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | Shown as the page title and in the menu. |
| `description` | yes | One sentence. |
| `order` | yes | Whole number. Pages are listed in this order. Must be unique. |
| `section` | no | Free text used to group pages. |

Translations:

| Field | Notes |
| --- | --- |
| `title`, `description` | Translated. |
| `translated_from` | The English file name, for example `projects.md`. |
| `source_checksum` | First 12 hex characters of the sha256 of the English file, with line endings normalised to LF. |

When the English page changes, its translations are stale and the build fails
until they are updated. The error prints the value to paste into
`source_checksum`. To compute it yourself:

```bash
bun -e 'const t=(await Bun.file("docs-site/pages/projects.md").text()).replace(/\r\n/g,"\n");console.log(new Bun.CryptoHasher("sha256").update(t).digest("hex").slice(0,12))'
```

## Links and images

- Link to another docs page as `/docs/<slug>`, never as a relative `.md` path.
- Link to the website with a root path such as `/pricing`.
- Add an image as `![Describe the picture](/docs-assets/<name>.<ext>)` and put
  the file in `assets/`. Only `png`, `jpg`, `webp` and `svg`, at most 1 MB each,
  with a name made of letters, digits, `.`, `_` and `-`.
- No raw HTML and no MDX. Plain Markdown only.

## Style

These pages are a help desk, not a manual. Write so someone can scan them in ten seconds.

- Start with one sentence saying what the page is for.
- Follow with a quick-start box that works as an implied summary: a blockquote with three to five bullets or numbered steps, and no heading of its own.
- Short sections, short bullets. One idea per bullet.
- Name buttons and menu items exactly as they appear, in bold: **Add Project**.
- Use blockquotes for **Tip:**, **Heads up:** and **Good to know:**, sparingly.
- Add a screenshot where it saves words. Describe it in the alt text.
- End with **Common questions** or a short list of links to related pages.
- Only describe what the app really does. If you are not sure, check the app or leave it out.

## Screenshots

Screenshots live in `assets/` as JPEG. Regenerate them from the demo project with:

```bash
bun run docs:screenshots            # all of them
bun run docs:screenshots budget     # just one
```

The list of shots is in `scripts/docs-screenshots.ts`. It needs macOS and the
Playwright browser (`bunx playwright install chromium`). Re-run it when the app's
look changes, then check the images before committing.

## Checking your work

```bash
bun run build:docs
```

This validates every page and writes the bundle to `dist-docs/` (not committed).
It fails with a list of problems if anything breaks the rules above.
