# RenoVote design system

RenoVote uses **shadcn/ui + Tailwind CSS** as its component foundation and a
custom visual language called **Civic Modern**.

## Product feeling

Clear, trustworthy, and alive. The interface should feel like a calm public
dashboard: confident hierarchy, warm accent color, readable data, and enough
motion to communicate state without becoming distracting.

## Visual foundations

- **Color:** deep ink foregrounds, warm orange primary actions, amber accents,
  and cool neutral surfaces. Semantic tokens (`primary`, `accent`, `muted`,
  `destructive`) are the only colors components should consume.
- **Surfaces:** layered cards use translucent backgrounds, soft borders, and
  backdrop blur over a subtle ambient gradient. Avoid opaque panels stacked on
  opaque panels.
- **Typography:** Inter/system sans for UI and data; strong size contrast for
  page titles, section headings, and supporting labels.
- **Shape:** rounded-md controls and rounded-xl cards. Keep radii consistent;
  do not introduce one-off corner values.
- **Depth:** use the shared shadow tokens and hover elevation. Avoid hard
  black shadows or permanent heavy outlines.

## Motion

Motion is functional: cards rise slightly on hover, content enters gently, and
controls transition color, elevation, and focus states. Respect
`prefers-reduced-motion` globally. Never use motion to delay access to content.

## Responsive behavior

Layouts should reflow from one column to a multi-column grid using Tailwind
breakpoints. Controls must remain usable at narrow widths; use wrapping,
stacking, or horizontal scrolling before shrinking text below readable sizes.

## Component rules

- Build new UI from `client/src/components/ui` primitives before adding a new
  component pattern.
- Add page-specific styling with utility classes, but keep color, radius,
  shadow, and motion decisions on the shared tokens.
- Public showcase and owner preview must share the same rendered page and
  presentation rules; preview-only controls belong outside the showcase frame.
- Every interactive element needs a visible keyboard focus state and a reduced
  motion-compatible interaction.
