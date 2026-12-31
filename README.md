# Arcade

Arcade runs locally owned cartridge and arcade packs in a static browser
app. EmulatorJS 4.2.3 runs pinned FinalBurn Neo, MAME 2003-Plus and FB Alpha
2012 CPS1/CPS2 WebAssembly cores. The local build also provides MAME 2000,
MAME 2010 and the general and Neo Geo editions of FB Alpha 2012.
FBNeo covers Neo Geo MVS, CPS3 and PGM.
The launcher, display profiles, bindings, firmware
selection, runtime rules and language catalogues are driven by JSON.

## Launch

Run from the root of this checkout and open the URL printed by the launcher.

```sh
make serve
```

A fresh checkout needs the pinned runtime and derived packs first. Put your
locally owned source ZIPs in `assets/roms/`. Keep the originals in place and use
`work/supplementary/` for any verified replacement dumps or BIOS files you
supply. The preparation tool opens archives read-only. The original source
inventory is also documented in the [read-only project asset mirror](https://drive.google.com/open?id=12ll1Es5NX6x6Afm0Crcc9KxFCB1x9lBE).

```sh
python3 scripts/fetch_runtime.py && python3 scripts/prepare_packs.py --previews
```

For a mounted backup, stage its archives outside the mount and compare
their SHA-256 digests with the local inventory before importing any ZIPs.

```sh
python3 scripts/audit_local_library.py /var/tmp/mame-extract-datas/neoragex
```

The comparison writes an ignored JSON report under `work/mounted-library/`
with ZIP integrity and identical local archives. A staged dump with a new
filename and byte signature can go into `assets/roms/`. A replacement
chip or BIOS for an existing title can go into `work/supplementary/`.
Keep BIOS-only collections in the supplementary directory so the library
counts cartridge archives rather than firmware. The preparer matches BIOS
members by chip signatures. For example, it emits a verified
`asia-s3.rom` as `sp-s3.sp1` for FBNeo when the size and CRC match.
See the [mounted-source audit](research/BOOT_REPORT.md#mounted-source-check)
for the latest inventory result.

Build the additional legacy WASM cores locally with
`bash scripts/build_legacy_cores.sh`. The inputs are pinned in
`config/legacy-build.json`. The build installs its SDK under `work/legacy-build/`
and places the resulting bundles under `vendor/emulatorjs/data/cores/`.

The cache command downloads the emulator, WASM cores and upstream ROM
metadata. It checks the byte count and SHA-256 of every download against
[config/fetch.json](config/fetch.json). Runtime playback uses the local origin.
For deployment with your own static host, serve `index.html`, `src/`,
`config/`, `vendor/emulatorjs/`, `work/previews/` and authorized `work/packs/` over HTTPS.
Keep your source archives private.

The loader uses verified ZIP members from the local inventory to prepare
parent and clone sets. Identical driver ZIPs share a generated archive
across cores. Firmware is checked separately, so a missing Neo Geo BIOS
doesn't block CPS or other independent games. Use the individual compatibility
report to identify missing chip names and checksums. The Gridlee test uses a
local copy of the ROM offered by its authors for non-commercial use.
[MAMEDev Gridlee download and terms](https://www.mamedev.org/roms/gridlee/).

## Library previews

Run `python3 scripts/prepare_previews.py` to add or refresh artwork for existing
packs. The resolver expands driver shortnames through the pinned FBNeo and
MAME DATs, then checks the corresponding Libretro snapshot, title-screen and
box-art indexes. It verifies upstream image blobs against the pinned tree
and stores the originals in gitignored `work/previews/`. Existing local
gameplay captures are used when upstream art is unavailable. Use `--offline`
to rebuild with cached art and local captures.

The catalog includes discovered archives and requested titles awaiting
local dumps. It has artwork for **204/204 entries**, including the **78**
with a verified Chromium boot. Artwork for a title awaiting a dump comes
from the thumbnail index. A gameplay capture appears separately in the proof
report.
[Libretro FBNeo thumbnails](https://github.com/libretro-thumbnails/FBNeo_-_Arcade_Games),
[Libretro MAME thumbnails](https://github.com/libretro-thumbnails/MAME).

## Playing

The library opens on **Playable**, which lists titles with a verified boot.
Use **All games** to see prepared and unverified imports, or **Needs ROM / BIOS**
to see titles without a verified route. For a browser-only import, drop ZIPs
on the library's drop area or choose **Select ZIP**. Keep the driver's shortname
as the filename, for example `dino.zip`. You can supply a split-set parent
and its BIOS in the same drop. Imports are checked for ZIP structure and
member CRCs and kept in the current origin's IndexedDB. Select **Play game**
to test the available cores. A successful boot remembers the core and captures
an in-browser preview. Browser imports use the supplied layouts; run the
local preparer for mixed revisions, damaged containers and chip-layout changes.

Select **Play game** from the library tile or player heading. Automatic routing
prefers a compatible core with a verified boot and tries the next complete
candidate if a launch reports an error. Choose a core for the current game in
**Settings** or in the player. A manual selection is saved per title. Titles
waiting for dumps or firmware show the preparation status when selected.

The first-player defaults are **5** for Coin, **Enter** for Start, the arrow
keys for movement and **Z X C V B N M H** for action buttons. Settings
can remap physical keys, gamepad indexes, buttons and axes, and touch slots. The JSON settings bundle includes the touch layout.
The touch deck appears on
coarse-pointer devices. Display choices include integer native scaling,
cabinet aspect, scanlines and smooth scaling. Pause, fullscreen and save/load
are available in the player when supported by the configured rules and core.

Save slots use IndexedDB on the current origin and are scoped by the core,
pack fingerprint, firmware fingerprint and BIOS choice. Save state files
can be exported and imported into a slot for the same pairing. SRAM exposed
through the libretro frontend is saved independently and can be exported and
imported when the core provides it. Some arcade cores write private NVRAM
files and expose no generic SRAM. The settings file carries the editable
preferences and bindings.

## Configuration

| File | Purpose |
| --- | --- |
| [core.json](config/core.json) | Runtime cache, core profiles, options, volume, boot timeout and save slots |
| [packs.json](config/packs.json) | Generated pack paths, checksums, drivers, titles, raster metadata and firmware availability |
| [controls.json](config/controls.json) | Physical bindings, virtual inputs, touch layout and gamepad deadzones |
| [display.json](config/display.json) | Display profiles, raster fallback, touch policy and theme |
| [rules.json](config/rules.json) | Limits, checksum verification, pause behavior, rewind and save policy |
| [i18n.json](config/i18n.json) | Language catalogues and fallback order |
| [prepare.json](config/prepare.json) | Input locations, pinned DAT profiles, firmware requirements and preferred variants |
| [fetch.json](config/fetch.json) | Locked upstream runtime and metadata files |
| [legacy-build.json](config/legacy-build.json) | Source revisions and checksums for the locally built WASM cores |
| [previews.json](config/previews.json) | Pinned artwork sources and explicit archive-to-driver aliases |
| [proofs.json](config/proofs.json) | Flagship inputs and browser capture settings |

## Reproduce the audit

Vendor the Playwright library with `python3 scripts/fetch_runtime.py --audit`.
Supply the path to an existing Chromium executable with `--chromium`. To
install the version pinned by Playwright in the checkout, use the commands
below. When there is no configured executable, Playwright resolves the browser
from `PLAYWRIGHT_BROWSERS_PATH`.

```sh
mkdir -p work/browser/tmp
TMPDIR="$PWD/work/browser/tmp" PLAYWRIGHT_BROWSERS_PATH="$PWD/work/browser/install" \
  node work/node_modules/playwright-core/cli.js install chromium
PLAYWRIGHT_BROWSERS_PATH="$PWD/work/browser/install" node scripts/browser_audit.mjs
PLAYWRIGHT_BROWSERS_PATH="$PWD/work/browser/install" node scripts/browser_audit.mjs --proofs
PLAYWRIGHT_BROWSERS_PATH="$PWD/work/browser/install" node scripts/browser_player_check.mjs
PLAYWRIGHT_BROWSERS_PATH="$PWD/work/browser/install" node scripts/browser_import_check.mjs
```

The server must be running during the audit. Use `--url` for a different port.
Per-pack checkpoints are in `work/browser/results/`. Use `--source` to
audit selected archives while leaving the full report intact. Use `--resume`
to reuse completed checkpoints when the pack, firmware, core and audit criteria
still match. A full audit captures fallback artwork for newly booted games.
Run the preview resolver
afterward to use those captures where the thumbnail indexes have no match.
The player check requires the local Gridlee and Metal Slug 1 packs and records
screenshots and save evidence under `work/proofs/player-check/`.

- [Compatibility research](research/COMPATIBILITY.md) and [chip-level evidence](research/compatibility.json)
- [Chromium boot report](research/BOOT_REPORT.md) and [per-archive results](research/boot-audit.json)
- [Gameplay proofs](research/GAMEPLAY_PROOFS.md) and [visual research](research/visual-notes.md)

`assets/`, `work/`, `target/`, `vendor/` and `refs/` are ignored. The platform
source uses [Business Source License 1.1](LICENSE). Upstream engines and
locally owned content retain their respective licenses.
