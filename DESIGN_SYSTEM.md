# RenoVote visual language

RenoVote shares the warm, editorial visual identity of the marketing site: cream surfaces, forest-green actions, sage accents, Geist interface text, and Fraunces display headings. This treatment replaces the former SaaS Modern palette. Keep the established shadcn/ui primitives and responsive workspace structure.

## Foundations

- Define semantic HSL color values in `client/src/index.css`. Use the corresponding Tailwind color utilities instead of literal colors in components.
- Light mode uses warm cream for the canvas, white cards, warm neutral secondary surfaces, soft sage for selected states, and deep green text and primary actions.
- Dark mode uses neutral warm-charcoal backgrounds, warm off-white text, and light sage actions. Preserve the existing theme toggle and persisted preference.
- Use `--font-sans` (Geist, with system fallbacks) for controls, labels, descriptions, and dense data. Use `--font-serif` (Fraunces, with Georgia fallback) for page headings, card titles, and budget summary figures.
- Keep existing danger, warning, and status meanings. Do not replace a meaningful status with a decorative brand color.
- Prefer fine borders, restrained shadows, and 6–8px control/card corners. Large photography can retain its existing softer corners.

## Application surfaces

- Keep desktop navigation, collapsed navigation, mobile bottom tabs, and the toolkit sheet. Highlight the selected destination with a sage surface and a narrow green edge.
- Maintain stable logo geometry, labeled icon buttons, keyboard focus indicators, touch targets, and reduced-motion behavior.
- Keep editable titles, prices, status controls, voting, menus, and photo actions in their current locations. Typography changes must not remove editing affordances.
- Preserve wrapping project, idea, and vendor layouts, showcase editing, and private/public boundaries. Restyling must not change data, permissions, visibility, routing, or workflows.
- Optional showcase stories are plain text, up to two paragraphs and 2,000 characters. Edit them within existing sections and cards; omit empty stories from public views. They follow their attached item's published visibility.
- Showcase fonts and color palettes are scoped to `.showcase-personalized`, including public detail dialogs. Keep workspace navigation on the default tokens. Curated palettes must retain readable contrast in light and dark mode. Notes and appearance customization require Plus or higher in commercial mode; self-hosted installs retain access.

## Verification

Run `bun run test` and `bun run build` for shared theme changes. Use the fixture-backed browser suite (`bun run test:browser`) to verify responsive layouts and existing editing and voting behavior without changing the local database. Visually review representative workspace and public-showcase pages in light and dark mode, at mobile and desktop widths.
