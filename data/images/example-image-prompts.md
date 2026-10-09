# Example project image prompts

Images for the practice project every new account starts with ("Example: Kitchen Refresh",
see `server/exampleProject.ts`). All fourteen below have been generated, converted to `.webp` with
`bun scripts/convert-sample-assets.ts`, registered in `SAMPLE_ASSETS` (`sql/demo-assets.ts`) and
used by the example. The other images in the example reuse existing demo files (the handmade
white tile, cream zellige tile and flat-panel oak cabinet photos).

The look matches the rest of the set: the white shaker kitchen, pale stone counters, warm brass
hardware and oak floors. The story they tell (and the task photo gallery follows it): a dated oak kitchen ("before"), the cabinets and
counters removed ("after", a finished task), and the white shaker kitchen it is heading toward
(the cover). When regenerating one, keep that story and the sizes below, and re-run the convert
script. New files also need uploading to the shared sample bucket, which the deploy does for
every file in `data/images`.

Sizes: photos are 16:9 or 3:2 landscape (the converter caps the long edge at 1600px); product
and logo images are square. The floorplan must stay 16:9 and uncropped: the app shows it in a
16:9 box and places the Kitchen marker by percentage (x 34, y 26), so the drawn kitchen has to
stay at the upper left.

## Example project cover

- Output: `example-kitchen-hero.png`
- Used for: the project's featured image, so the example showcase opens with a picture.
- Seed role: the finished-kitchen goal the project is working toward.

Prompt:

> Use case: photorealistic-natural. Asset type: RenoVote example project cover photo, landscape 3:2. Generate a bright, calm, finished residential kitchen that looks like a realistic goal for a modest renovation, not a luxury showroom: white shaker cabinets with warm brass pulls, pale quartz counters, a handmade white tile backsplash with a slightly irregular glaze, a simple farmhouse sink, oak flooring, and a window letting in soft morning daylight. Eye-level wide editorial architectural photography with natural, lived-in styling: one bowl of lemons and a folded linen towel, nothing more. Believable proportions and clean straight lines. No people, text, logos, readable labels, watermark, collage, or dramatic lens effects.

## Example project starting photo

- Output: `example-kitchen-before.png`
- Used for: the project's starting image, the "before" next to the cover above.
- Seed role: the same kitchen before any work, so the before and after feel like one room.

Prompt:

> Use case: photorealistic-natural. Asset type: RenoVote example project "before" photo, landscape 3:2, same room and camera position as a bright white shaker kitchen with a window on the left, but showing it before renovation. Generate a dated, tired but ordinary kitchen: worn honey-oak cabinets with old brass-tone handles, laminate countertops, a dull beige tile backsplash, a standard double sink, vinyl flooring, a plain ceiling light, and harsh overhead lighting. Clean and empty of clutter, not a disaster or a ruin, the kind of kitchen someone lives with for years before deciding to update it. Eye-level wide photography, flat realistic light. No people, text, logos, watermark, collage, or dramatic demolition.

## Classic subway tile

- Output: `example-idea-subway-tile.png`
- Used for: the "Classic subway tile" idea and its product, the plain third option in the
  backsplash decision.
- Seed role: the safe, inexpensive choice next to the handmade and zellige tiles.

Prompt:

> Use case: product-mockup. Asset type: RenoVote fictional renovation product card, square catalog photo. Generate a neat stack of classic white glossy ceramic subway tiles, 3x6 inch, with a few tiles laid in a running-bond pattern in front of the stack to show the grout lines, on a warm off-white studio surface with soft natural shadows. A small sample of light gray grout and a plastic spacer sit beside them. Clean photorealistic product photography, the whole arrangement visible, neutral and understated, with the tiles clearly plain and uniform in contrast to handmade tile. No people, text, brand logos, readable labels, watermark, collage, or decorative props.

## Example floorplan

- Output: `example-floorplan.png` (16:9, no text)
- Used for: the address floorplan behind the Kitchen room marker.

Prompt:

> Use case: illustration-diagram. Asset type: RenoVote example floorplan background, landscape 3:2. Generate a clean, simple architectural floor plan of a small single-storey home seen from directly above, drawn as crisp black and teal line art on a plain white background, like a tidy blueprint-style drawing. Layout: a kitchen in the upper-left corner, roughly one fifth of the width and one seventh of the height of the drawing, with a counter run along its top and left walls, a sink, and a range symbol, opening onto a dining area to its right and an open living room below and to the right. Behind them, a hallway, one bathroom, and two bedrooms across the lower and right parts of the plan. Thick teal exterior walls, thinner lines for interior walls, door swing arcs, window gaps, and simple furniture outlines (sofa, dining table with chairs, beds). Generous white margin around the drawing. Absolutely no text, no letters, no numbers, no dimension lines, no labels, no watermark, no logo, no color fills, no 3D perspective, no shadows.

## Shaker cabinets

- Output: `example-idea-shaker-cabinets.png` (1:1)
- Used for: the "Shaker cabinets" idea and its product.

Prompt:

> Use case: product-mockup. Asset type: RenoVote fictional renovation product card, square catalog photo. Generate a set of white shaker-style kitchen cabinets: a base cabinet with two doors and a drawer above, and a wall cabinet beside it, with recessed-panel doors, simple warm brass cup pulls, and a small stack of two matching door samples leaning in front. Warm off-white studio surface with soft natural shadows. Clean photorealistic product photography, everything visible, understated and unbranded. No people, text, logos, readable labels, watermark, collage, or decorative props.

## Task "after" photo

- Output: `example-task-demo-after.png` (3:2)
- Used for: the "Remove old cabinets" task's after photo and cover. Its before photo is `example-kitchen-before`.

Prompt:

> Use case: photorealistic-natural. Asset type: RenoVote example task "after" photo for a kitchen cabinet-removal task, landscape 3:2, same room, window on the left and camera position as the reference image. Use the reference ONLY for the room shape, window and camera angle. Show the kitchen after the old cabinets and countertops have been removed and the space cleaned: bare painted walls with faint outlines where the cabinets hung, capped plumbing stubs and a bare outlet, a swept vinyl floor, the window and a plain ceiling light, and nothing else in the room. Tidy, completed-job look, no debris pile, no dust cloud. Eye-level wide photography with flat realistic daylight. No people, text, logos, watermark, collage, or dramatic demolition.

## Vendor logo

- Output: `example-vendor-logo.png` (1:1; cropped tight to the badge before converting)
- Used for: the "Example Contractors" vendor.

Prompt:

> Use case: logo-brand. Asset type: RenoVote fictional contractor logo mark, square. Generate a simple, friendly, flat vector-style emblem for a small local renovation contractor: a rounded square badge in deep teal with a clean white outline of a house roofline above a small hammer, centred, with generous padding. Two flat colours only (deep teal and white) on a plain white background. No text, letters, numbers, taglines, gradients, shadows, textures, or watermark.

## Process photos (the task gallery)

These attach to tasks as the project's photo gallery (see `gallery` in `server/exampleProject.ts`).
Use `example-task-demo-after` as the reference for the room shape, window on the left and camera
angle on the ones marked "same room". The galley-kitchen "before" is a different layout, so do not
use it as a reference. All are 3:2 landscape, 1536 × 1024, except the sketch (flat lay, any
landscape ratio).

| File | Task | What it shows |
|---|---|---|
| `example-demo-progress.png` | Remove old cabinets | Same room halfway: uppers gone, lowers still in, drill, pry bar, gloves, doors stacked by the window |
| `example-demo-dumpster.png` | Remove old cabinets | Roll-off dumpster in a driveway full of the old oak cabinets, laminate and double sink |
| `example-walls-primed.png` | Patch and prime walls (after) | Same room, walls patched and primed white, capped plumbing, paint tray, drop cloth, bucket. Its "before" is `example-task-demo-after` |
| `example-layout-marked.png` | Measure and mark layout | Same room with blue painter's tape and pencil marks for cabinet positions, tape measure, level, notepad |
| `example-layout-sketch.png` | Measure and mark layout | Flat lay: pencil U-shaped kitchen sketch on graph paper, pencil, eraser, tape measure. Lines and arrows only, no text |
| `example-cabinet-door-samples.png` | Order cabinets | A white shaker door sample and a flat-panel oak door sample against a white wall on a plywood sheet over sawhorses, with a paint swatch fan and a brass pull |
| `example-tile-samples.png` | Install backsplash | Handmade white, cream zellige and plain white subway tile samples taped to a primed wall above a plywood counter |

Prompts used (condensed; each ended with "No people, text, logos, watermark, collage, or dramatic
effects"): describe the scene exactly as in the table, "photorealistic-natural, landscape 3:2",
"eye-level wide photography, soft natural daylight", and for the same-room shots "use the reference
ONLY for the room shape, window and camera angle". Avoid readable text: image models garble it,
which is why the sketch and the tape marks are abstract.
