# Visual research

The repository began without a browser surface. There was no existing app to
capture. Before implementation, ten arcade gameplay captures were downloaded
from the [Libretro FBNeo snapshot collection](https://github.com/libretro-thumbnails/FBNeo_-_Arcade_Games/tree/701bce96b276cabee65970b57d8aa00926f692bc/Named_Snaps).
The local source manifest is `refs/visual-references/sources.json`. The
contact sheet at `work/reference-sheet.png` was inspected directly. Individual
references are listed in [GAMEPLAY_PROOFS.md](GAMEPLAY_PROOFS.md).

The six Metal Slug captures keep the score and timer against the upper edge,
with credits close to the lower edge. Dense foreground sprites stay distinct
from layered scenery through high local contrast. KOF '98 and 2002 use
symmetrical health bars, a centered timer and narrow super meters at the
bottom. Blazing Star uses thin vertical projectile trails and a compact
bottom HUD. Shock Troopers combines a top-down playfield with a tall
left-edge life gauge. These are arcade versions in play. The snapshot
collection does not establish physical-PCB provenance.

Keep the canvas centered on a matte black field, with no overlapping controls
or decorative labels. Preserve HUD edges and viewable playfield. Default to
nearest-neighbor scaling, favor whole-pixel multiples when the game raster
fits, and offer native and cabinet aspect separately. A CRT effect should be
optional and have no impact on proof screenshots. Assess alignment, palettes,
sprite edges, scroll, HUD clipping, and actual input response. Exact pixel
comparison requires the same driver, region, frame and crop.

The launcher will put a compact search and library rail beside the viewport
on desktop and below it on narrow displays. Use muted labels and a bright
accent for the selected game, keyboard focus and the primary action, with
visible focus rings and adequately sized touch targets.

## Browser verification

Inspected the desktop shell in `work/shell-desktop.png`, the remapping
dialog in `work/shell-settings.png`, the missing-pack diagnostic in
`work/shell-bootstrap.png`, and the Pixel 7 narrow shell in
`work/shell-mobile.png` and `work/shell-mobile-playing.png`. The library
moves below the game at the narrow breakpoint, with one touch deck outside
the video. A duplicate EmulatorJS touch overlay was found and removed.
The desktop Chromium run verified search, key capture and conflict
rejection, pause and loading an IndexedDB state after exiting and reopening
a game. The narrow run verified the rendered canvas and visibility of the
configured deck.

Three additional arcade references were collected for the substitute proof
sessions. The shooter snapshot shows the 1P score and credit count against a
vertical playfield. Breakers Revenge and Samurai Shodown II frame the fighters
with a round timer, health bars and lower power meters. Their sources are in
the same local reference manifest.

## Launcher previews

Reviewed the previous desktop capture in `work/shell-desktop.png` and the
arcade snapshot sheet in `work/reference-sheet.png` before changing the
launcher. The original selection stage had generous space but no visual cue
beyond the title. The snapshots retain distinct palettes, HUD silhouettes and
sprite detail at a small size when their full aspect ratio is preserved.

Use a centered, uncropped arcade frame on the selection stage and a compact
image grid in the library. Keep the title, year and runnable state legible
outside the art. Use nearest-neighbor enlargement for low-resolution snaps
and keep box art in its original aspect ratio. Missing assets should render a
styled placeholder without an empty image element or a broken-image icon.

Inspected the updated desktop and Pixel 7 layouts in
`work/proofs/launcher-preview.png` and `work/proofs/launcher-preview-mobile.png`.
The selected snapshot fills the player without cropping the timer or credits,
and the library uses three columns on desktop and two at the tested mobile
width. Chromium decoded all 181 card images, switched to an unavailable
cartridge's preview, launched and exited a playable game, and replaced a
deliberately missing image with the styled placeholder.

## Multi-core and save controls

Chromium baselines at 1440 × 940 and Pixel 7 are in `work/baseline/`.
The accent Play action is easy to find next to the selected title. A blocked
firmware selection dims the action and leaves the reason in the preview
caption. The narrow layout keeps the preview readable. The long input grid
uses most of the settings viewport, with control labels wrapping at that size.
Keep Play in the heading, give blocked titles an actionable diagnosis, and
place core selection and volume before the input grid. Let storage actions
wrap in a separate row so they fit beneath the display on a narrow screen.

The desktop and Pixel 7 follow-up captures show the per-tile Play action,
the core and volume controls above bindings, and wrapping save controls.
The narrow Cadillacs and Dinosaurs card shows the requested dump name next
to its preview. Compare the saved, fresh-boot and restored Metal Slug
frames in the [player check contact sheet](../work/proofs/player-check/contact-final.png).

## Local ZIP import

The desktop and Pixel 7 baselines are in `work/baseline/import-contact.png`.
The library opens on the mixed grid, so unavailable entries compete with
playable games in the first row. The filter sits beside search and remains
reachable on both widths. Place the ZIP drop area directly below those
filters, use the existing accent for the picker and drop highlight, and put
import feedback above the grid. The player keeps its existing Play action.

The Chromium follow-up confirmed the ZIP picker remains visible at narrow
width and that the browser capture appears on the imported tile after reload.
[Desktop and narrow import captures](../work/proofs/import/contact.png).
