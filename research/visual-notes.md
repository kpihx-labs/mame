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
