# Chromium gameplay proofs

Eight sessions were recorded in Chromium with the pinned MAME 2003-Plus
WASM core, including five of the original flagship titles. The harness
sent Coin and Start through the launcher's keyboard mapping and held movement,
jump or attack inputs for a measured number of emulated frames. Canvas
screenshots use a 2× browser capture scale. The short WebM clips are silent.
Each reference is an arcade-version snapshot from the pinned
[Libretro FBNeo collection](https://github.com/libretro-thumbnails/FBNeo_-_Arcade_Games/tree/701bce96b276cabee65970b57d8aa00926f692bc/Named_Snaps).
The game and reference frames are from different sessions.

| Title and driver | Arcade reference | Chromium capture | Visual and interactive result |
| --- | --- | --- | --- |
| Metal Slug 1 · `mslug` | [Arcade PNG](../refs/visual-references/metalslug1.png) | [Screenshot](../work/proofs/metalslug1/gameplay.png) · [Clip](../work/proofs/metalslug1/gameplay.webm) | Mission 1 jungle and bridge. The character moved past enemies and the score rose. Upper arms and timer HUD and lower credit line align with the reference layout. |
| Metal Slug 2 · `mslug2` | [Arcade PNG](../refs/visual-references/metalslug2.png) | [Screenshot](../work/proofs/metalslug2/gameplay.png) · [Clip](../work/proofs/metalslug2/gameplay.webm) | Mission 1 desert, with player motion, a blade enemy and the score at 100. Dune parallax and the arcade score, timer and credit placement are visible. |
| The King of Fighters ’98 · `kof98n` | [Arcade PNG](../refs/visual-references/kof98.png) | [Screenshot](../work/proofs/kof98/gameplay.png) · [Clip](../work/proofs/kof98/gameplay.webm) | The team select advanced into a round, and the browser inputs produced a two-hit combo. The reference uses another stage. Health, timer, lower power meters and hit effects are visible. |
| Blazing Star · `blazstar` | [Arcade PNG](../refs/visual-references/blazingstar.png) | [Screenshot](../work/proofs/blazingstar/gameplay.png) · [Clip](../work/proofs/blazingstar/gameplay.webm) | Ship selection advanced into Stage 1. The ship changed position while the waterfall scrolled. The score banner, shot meter and credit text retain their edge placement. |
| Shock Troopers · `shocktro` | [Arcade PNG](../refs/visual-references/shocktroopers1.png) | [Screenshot](../work/proofs/shocktroopers1/gameplay.png) · [Clip](../work/proofs/shocktroopers1/gameplay.webm) | The mode and character selection advanced into live combat. The player reached 12,000 points, with the life bar, weapon panel and credits in their reference positions. |
| Breakers Revenge · `breakrev` | [Arcade PNG](../refs/visual-references/breakersrevenge.png) | [Screenshot](../work/proofs/breakersrevenge/gameplay.png) · [Clip](../work/proofs/breakersrevenge/gameplay.webm) | Substitute fighter. A Sho versus Tia round shows movement, close-range attacks, damage and the arcade health and power meters. |
| Aero Fighters 2 · `sonicwi2` | [Arcade PNG](../refs/visual-references/sonicwings2.png) | [Screenshot](../work/proofs/sonicwings2/gameplay.png) · [Clip](../work/proofs/sonicwings2/gameplay.webm) | Substitute shooter. Aircraft, projectiles and an explosion appear over the moving first-stage scenery with the reference score and credit layout intact. |
| Samurai Shodown II · `samsho2` | [Arcade PNG](../refs/visual-references/samuraishodown2.png) | [Screenshot](../work/proofs/samuraishodown2/gameplay.png) · [Clip](../work/proofs/samuraishodown2/gameplay.webm) | Substitute fighter. Haohmaru enters a round with a moving opponent and a visible slash effect. Life bars, the timer and both POW gauges remain visible. |

See the [local side-by-side contact sheet](../work/proofs/comparison.png).
Untrimmed recordings are saved as `session.webm` beside each short clip.
The full [browser audit](BOOT_REPORT.md) covers the 182-source inventory.

## Current multi-core and save checks

Chromium 161.0.8219.4 exercised the real player and WASM cores. Gridlee
started in FBNeo and switched to MAME 2003-Plus from Settings. The audit
also reran the interactive Metal Slug 2 and The King of Fighters ’98
sequences. [Gridlee canvas](../work/proofs/gridlee/gameplay.png) ·
[Metal Slug 2 canvas](../work/proofs/metalslug2/gameplay.png) ·
[KOF ’98 canvas](../work/proofs/kof98/gameplay.png).

The player saved Metal Slug during its first mission, reloaded the page,
relaunched the cartridge and loaded the IndexedDB slot while paused. The
restored canvas returned to the mission with the player, enemies, timer and
score. The downloaded state payload matched the saved 1,593,072 bytes and
was imported into a second slot. The core briefly advances its loop while
processing a load. The serializations after loading therefore differ from
the saved bytes and the check measures the return to the saved scene.
[Saved mission](../work/proofs/player-check/metal-slug-saved.png) ·
[Fresh boot](../work/proofs/player-check/metal-slug-fresh-boot.png) ·
[Restored mission](../work/proofs/player-check/metal-slug-restored.png) ·
[Machine-state measurements](../work/proofs/player-check/result.json).

The tested MAME 2003-Plus session exposed no generic SRAM data. The
available save evidence covers state slots and state files. Core-private
NVRAM needs a separate implementation and round-trip test.

The player check rejected a corrupted state file and verified persistent
keyboard and gamepad bindings, including press and release of a simulated
gamepad button after reload. It also checked the CRT filter, fullscreen
and the narrow touch deck. [Desktop settings](../work/proofs/player-check/desktop-settings.png) ·
[Mobile settings](../work/proofs/player-check/mobile-settings.png).

Marvel vs. Capcom, X-Men vs. Street Fighter, Marvel Super Heroes,
Captain America and the Avengers, The Punisher, Cadillacs and Dinosaurs,
Captain Commando and Street Fighter III have catalog entries that require
local dumps. Their previews are artwork. The missing-dump path was
exercised on mobile. [Cadillacs and Dinosaurs diagnostic](../work/proofs/player-check/mobile-missing-dino.png).

## Original flagships without gameplay captures

| Title | Arcade reference | Verified blocker |
| --- | --- | --- |
| Metal Slug X | [Arcade PNG](../refs/visual-references/metalslugx.png) | Both cores require the corrupt sprite chip with CRC32 `fd602019`. No local exact recovery passed validation. |
| Metal Slug 3 | [Arcade PNG](../refs/visual-references/metalslug3.png) | The nearest FBNeo decrypted set is missing P1 `9c42ca85`. The MAME set needs the encrypted program and graphics. |
| Metal Slug 4 | [Arcade PNG](../refs/visual-references/metalslug4.png) | Program, graphics and sound signatures do not complete any tested driver variant. |
| Metal Slug 5 | [Arcade PNG](../refs/visual-references/metalslug5.png) | The local fixed tile matches a decrypted variant. The remaining bytes do not complete its required manifest. |
| The King of Fighters 2002 | [Arcade PNG](../refs/visual-references/kof2002.png) | The closest decrypted set lacks the exact sound-program dump `1c661a4b`. The MAME cartridge candidate has further signature mismatches. |

The browser proofs validate geometry, readable HUD edges, sprite movement and
scene composition. Pixel equality across reference and local files would
require the same driver revision, region, frame and crop.
