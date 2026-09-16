# RenoVote demo image prompts

Use these prompts to replace the files named below in `sql/generated_images/`.
Every image belongs to one role only: task progress, idea, product, vendor, or
marketing. Do not reuse one image in another role.

## Shared visual language

Use this grounding line in every prompt:

> Photorealistic renovation documentation for the same warm, late-1990s suburban home; soft morning daylight, restrained warm oak, ivory, and aged-brass palette, natural material texture, eye-level 28mm-equivalent lens, editorial but believable, no people, no text, no logos, no watermarks.

For a before/after pair, generate the **after** first. Generate or edit the
before from that image, preserving the exact room geometry, window locations,
camera position, lens, crop, daylight direction, and perspective. Change only
the construction state. Use a 3:2 landscape frame for task photos and 4:3
landscape frame for ideas.

## Task progress pairs

| Files | Prompt |
| --- | --- |
| `task-demo-before.png` / `task-demo-after.png` | **Before:** dated kitchen with intact medium-oak cabinets, laminate counter, older white appliances, and original tile. **After:** the same kitchen after careful finish removal: drywall and framing remain intact; cabinet doors, hardware, sink, and trim are neatly padded and staged for reuse; floor protection is in place. This is salvage work, not demolition to studs. |
| `task-prep-before.png` / `task-prep-after.png` | **Before:** same kitchen with reusable finishes and organized material stacks awaiting removal. **After:** same camera view after final clearing: empty swept room, intact walls where possible, patched subfloor, protected openings, no staged materials; ready for rough-in. |
| `task-framing-before.png` / `task-framing-after.png` | **Before:** empty living room with a narrow cased opening and intact drywall. **After:** exact same view with a wider opening, clean new header and framing, protected floor, no furniture; ready for trade work. |
| `task-roughin-before.png` / `task-roughin-after.png` | **Before:** clean, open kitchen wall cavities before utilities. **After:** same view with orderly electrical boxes, wiring, supply lines, and drain plumbing installed; no cabinetry or drywall. |
| `task-cabinetry-before.png` / `task-cabinetry-after.png` | **Before:** same kitchen range wall after rough-in and drywall, with no cabinetry, counters, tile, or appliances. **After:** cabinetry and handmade cream tile installed, counters still protected, small orderly tile-box stack, no final styling. |
| `task-styling-before.png` / `task-styling-after.png` | **Before:** primary bedroom with patchy primed walls, unfinished fixtures, protected/bare floor, and a small paint setup. **After:** exact same view with warm off-white paint, oak floor, upholstered bed, linen bedding, brass sconce, and restrained final styling. |

## Idea images

These are concept photographs, never task-progress images or product-card
photos.

| File | Prompt |
| --- | --- |
| `idea-salvage-plan.png` | Editorial overhead material-planning photograph: reclaimed hardware, wood samples, floor-protection paper, measuring tape, and an unreadable pencil sketch on a warm worktable. |
| `idea-backsplash-selection.png` | Editorial close-up of handmade cream zellige tile samples, warm grout sample, and light-oak material board; tactile glaze variation, no installed kitchen. |
| `idea-roughin-plan.png` | Editorial fixture-planning board: unbranded aged-brass finish sample, dimmer control sample, unreadable floorplan sketch, and a short electrical cable. |

## Replacement checklist

1. Replace only the named file under `sql/generated_images/`; keep its filename.
2. Confirm each task pair has the same viewpoint before replacing it.
3. Run `just dev demo` to reseed the local asset store and published demo.
4. Run `bun run test` before committing. The demo photo tests reject duplicate task URLs and aliased asset paths.
