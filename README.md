# mame — browser-first arcade / Neo Geo prototype

**Status: prototype only — not an installed emulator, not a playable release yet.**
No emulator binary, launcher, or proprietary ROM byte is committed to Git.
This repository is the **single source of truth** for a clean, cross-platform,
browser-first arcade execution harness.

## Direction

One static, browser-first web app built on **EmulatorJS / FBNeo WebAssembly**.
Arcade, Neo Geo, and related cartridge systems are treated as content packs
loaded into one agnostic WASM core: Neo Geo is a subset of the MAME/FBNeo
driver family, so a single browser harness covers both the 181 archived
cartridge sets and the Neo Geo BIOS dependencies.

- Runs on Linux, Windows, macOS, and any static web host: browser + WASM only.
- Zero OS-specific native install, zero Wine, zero pinned system emulator.
- Local static serving (`python3 -m http.server`) and hosted deployment share
  the exact same codebase.
- **100% content-agnostic**: no game titles, driver IDs, key bindings, BIOS
  labels, or content strings are hardcoded in code. Everything is driven by
  versioned JSON manifests.

## Guiding principles

- **Browser-first, cross-platform.** Rendering, input, audio, and overlays target
  the browser as the primary runtime; headless/browser verification is preferred
  over platform-specific native launchers.
- **Zero external disk dependency.** All owned data lives inside the gitignored
  `assets/` directory of this checkout. No path outside the repo is required to
  bootstrap or run the prototype.
- **100% JSON-customizable.** Core manifest, content packs, driver options,
  input maps, display profile, i18n catalogs, and runtime behaviour are
  expressed as versioned, validated, portable JSON documents. No source edits
  are needed to change behaviour.
- **Never commit heavy assets.** `assets/`, `work/`, and `target/` are
  gitignored. Binary ROM archives, BIOS archives, and derived state remain out
  of Git history forever.

## Owned assets & Gdrive bootstrap (read-only)

Preserved, locally owned data is mirrored on Gdrive for bootstrap on another
machine (2.7 GiB, 183 zip archives: 181 cartridge sets plus `neogeo.zip` and
`uni-bios 1.3.zip` under `assets/roms/`). **None of it is committed.**

- **Read-only Gdrive share link (folder):**
  <https://drive.google.com/open?id=12ll1Es5NX6x6Afm0Crcc9KxFCB1x9lBE>
  (anyone with the link can view; no edit access)

Bootstrap on a fresh clone (requires `rclone` with a configured `gdrive`
remote):

```sh
# From the repo root
mkdir -p assets/roms
HOME=/home/kpihx rclone copy \
  "gdrive:Labs/KpihX-Labs/Games/mame/assets/" \
  assets/ --transfers 8
```

Or download the folder through the read-only share link above and place its
contents in `assets/`. Only owned data lives there; nothing in git depends on
an external game directory or other disk path.

Note on the archived `_Getintopc.com_ExtraMAME_22.3.rar` (129 MiB): its RAR5
header is password-encrypted and neither `unrar` nor `7z` can list it with the
common archive passwords, so no extra ROMs could be recovered from it. Windows
`.exe` installers and emulator binaries from that archive are explicitly
discarded — this repository keeps no Windows executables.

## 100% JSON-customizable roadmap

A single versioned config family governs the harness; see `config/` for the
canonical examples and `CONTRACT.md` for the validation rules:

| Domain | JSON document | Responsibility |
|---|---|---|
| Core | `config/core.json` | engine selection, WASM core options, save strategy |
| Content | `config/packs.json` | immutable content-pack discovery, checksums, ordering |
| Controls | `config/controls.json` | keyboard / gamepad bindings, players, deadzones, chords |
| Display | `config/display.json` | aspect, scaling, filters, fullscreen, touch overlay |
| Rules | `config/rules.json` | runtime behaviour flags, limits, save-state policy |
| i18n | `config/i18n.json` | UI catalogues, language fallback chain |

Milestones:

1. Static web shell embedding EmulatorJS / FBNeo WebAssembly with local pack
   loading, zero native binary dependencies, and explicit bootstrap errors.
2. Strict, versioned JSON schema for all domains above with actionable
   validation errors and full config import/export.
3. High-craft presentation: responsive canvas, crisp scaling, fullscreen,
   focus management, gamepad hot-plug, accessible touch overlay, browser-side
   save persistence.
4. Cross-browser and cross-infra verification (Chromium, Firefox, WebKit;
   local static server and hosted deployment) with no per-machine install.

## Mandatory visual-research note for future agents

Before implementing or changing **any** UI, presentation, overlay, canvas
layout, control legend, or theme, future agents **must perform visual research**
first: capture and inspect reference screenshots of the current browser build
and target visual direction (using the browser/visual tooling available in the
environment), document observed layout, typography, contrast, spacing, and
interaction states in `research/visual-notes.md`, and only then write code.
Do not design UI from text alone and do not assume a native emulator frontend's
appearance. Re-run visual verification after each UI change.

## Repository layout (prototype)

```text
assets/       gitignored; locally bootstrapped immutable data packs (never committed)
work/         gitignored; scratch / derived state
target/       gitignored; build output
vendor/       gitignored; optional vendored web dependencies
refs/         gitignored; upstream reference material
config/       versioned, validated JSON configuration (100% customization)
research/     visual-research notes and architecture findings
scripts/      local research / QA helpers
src/          browser-first harness sources (planned)
```

## Mirrors

- GitLab: `https://gitlab.com/kpihx-labs/games/mame` (public)
- GitHub: `https://github.com/kpihx-labs/mame` (public)

## License

Business Source License 1.1. Personal, noncommercial, teaching, and academic
production use is granted; the code converts to `AGPL-3.0-only` on
2030-12-29. Preserved data packs and third-party WASM/core dependencies retain
their own licenses and are not redistributed by this repository.
