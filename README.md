# Arcade

Arcade runs locally owned cartridge and arcade packs in a static browser
app. EmulatorJS runs the pinned FinalBurn Neo and MAME 2003-Plus WebAssembly
cores in Chromium. The launcher, display profiles, bindings, firmware
selection, runtime rules and language catalogues are driven by JSON.

## Launch

Run from the root of this checkout. Open **http://127.0.0.1:8000/**.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

A fresh checkout needs the pinned runtime and derived packs first. Put your
locally owned source ZIPs in `assets/roms/`. Keep the originals in place and use
`work/supplementary/` for any verified replacement dumps or BIOS files you
supply. The preparation tool opens archives read-only. The original source
inventory is also documented in the [read-only project asset mirror](https://drive.google.com/open?id=12ll1Es5NX6x6Afm0Crcc9KxFCB1x9lBE).

```sh
python3 scripts/fetch_runtime.py && python3 scripts/prepare_packs.py --previews
```

The cache command downloads the emulator, WASM cores and upstream ROM
metadata. It checks the byte count and SHA-256 of every download against
[config/fetch.json](config/fetch.json). Runtime playback uses the local origin.
For deployment with your own static host, serve `index.html`, `src/`,
`config/`, `vendor/emulatorjs/`, `work/previews/` and authorized `work/packs/` over HTTPS.
Keep your source archives private.

## Library previews

Run `python3 scripts/prepare_previews.py` to add or refresh artwork for existing
packs. The resolver expands driver shortnames through the pinned FBNeo and
MAME DATs, then checks the corresponding Libretro snapshot, title-screen and
box-art indexes. It verifies upstream image blobs against the pinned tree
and stores the originals in gitignored `work/previews/`. Existing local
gameplay captures are used when upstream art is unavailable. Use `--offline`
to rebuild with cached art and local captures.

The generated `config/packs.json` catalog retains discovered games even
when they have no compatible pack. Chromium verified **65/65 runnable**
and **181/181 discovered** titles with real arcade previews. The
[launcher screenshot](work/proofs/launcher-preview.png) and
[mobile screenshot](work/proofs/launcher-preview-mobile.png) are local.
[Libretro FBNeo thumbnails](https://github.com/libretro-thumbnails/FBNeo_-_Arcade_Games),
[Libretro MAME thumbnails](https://github.com/libretro-thumbnails/MAME).

## Playing

Search the library. Choose a matching core and available firmware, then select
**Play game**. The first-player defaults are **5** for Coin, **Enter** for Start,
arrow keys for movement, and **Z X C V** for the four action buttons. Settings
can remap physical keys, gamepad buttons and axes. The touch deck appears on
coarse-pointer devices. Display choices include integer native scaling,
cabinet aspect, scanlines and smooth scaling. Pause, fullscreen and save/load
are available in the player when supported by the configured rules and core.

Save slots use IndexedDB on the current origin and are scoped by the core,
pack fingerprint, firmware fingerprint and BIOS choice. The settings file
contains JSON configuration. Save-state binaries remain in the browser.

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
```

The server must be running during the audit. Use `--url` for a different port.
Per-pack checkpoints are in `work/browser/results/`. Use `--source` to
audit selected archives while leaving the full report intact.

- [Compatibility research](research/COMPATIBILITY.md) and [chip-level evidence](research/compatibility.json)
- [Chromium boot report](research/BOOT_REPORT.md) and [per-archive results](research/boot-audit.json)
- [Gameplay proofs](research/GAMEPLAY_PROOFS.md) and [visual research](research/visual-notes.md)

`assets/`, `work/`, `target/`, `vendor/` and `refs/` are ignored. The platform
source uses [Business Source License 1.1](LICENSE). Upstream engines and
locally owned content retain their respective licenses.
