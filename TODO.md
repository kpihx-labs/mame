# TODO — mame browser-first prototype

Status: **prototype, not installed**. Browser-first execution via
EmulatorJS / FBNeo WebAssembly; no native emulator binary and no Windows
`.exe` install path.

## Bootstrap & isolation

- [x] Copy all 181 cartridge ROM archives plus `neogeo.zip` and
      `uni-bios 1.3.zip` into gitignored `assets/roms/` (183 files, 2.7 GiB).
- [x] Inspect `_Getintopc.com_ExtraMAME_22.3.rar` with `unrar` / `7z`:
      RAR5 header is password-encrypted with an unknown password; no extra
      ROMs recovered; Windows `.exe` discarded.
- [x] Gitignore `assets/`, `work/`, `target/`, `vendor/`, `refs/`, `AGENTS.md`.
- [x] Mirror `assets/` to `gdrive:Labs/KpihX-Labs/Games/mame/assets/` and
      publish a read-only share link with bootstrap instructions in `README.md`.
- [x] Publish public GitLab and GitHub repos; push GitLab first, then GitHub.

## Browser-first runtime (EmulatorJS / FBNeo WASM)

- [ ] Add a static web shell embedding EmulatorJS / FBNeo WebAssembly with
      local `assets/roms/` pack loading and no native binary dependency.
- [ ] Support local static serving (`python3 -m http.server`) and hosted
      deployment across Linux, Windows, macOS, and web infra (cross-infra).
- [ ] Implement content-pack discovery and checksum verification before
      launch, with a clear bootstrap error when `assets/` is empty.
- [ ] Add high-craft presentation: responsive canvas, crisp scaling,
      fullscreen, focus management, gamepad hot-plug, accessible overlay UI.
- [ ] Persist browser-side save state in isolated storage; never write to the
      user's original game directory.

## 100% JSON customization (content-agnostic)

- [ ] Define one strict, versioned JSON configuration schema with zero
      hardcoded content identifiers (see `config/`).
- [ ] Core JSON: WASM core selection, timing, save strategy.
- [ ] Packs JSON: immutable content-pack manifests, checksums, discovery order.
- [ ] Controls JSON: players, keyboard/gamepad bindings, deadzones, chords,
      presets, conflict detection.
- [ ] Display JSON: aspect, scaling, filters, fullscreen, touch overlay.
- [ ] Rules JSON: runtime/behaviour flags and limits.
- [ ] i18n JSON: UI catalogues, canonical IDs, explicit fallback chain.
- [ ] Validate every domain with actionable errors; support import/export of
      the complete configuration.
- [ ] Keep all content payloads (ROM archives, BIOS, previews) outside Git.

## Mandatory visual research (future agents)

- [ ] Before any UI/presentation work, capture and inspect browser screenshots
      and visual references; record findings in `research/visual-notes.md`.
- [ ] Re-verify visually after each UI change across desktop and touch widths.

## Verification & release gates

- [ ] Automated smoke test of the web shell against bootstrapped packs.
- [ ] Cross-browser verification (Chromium, Firefox, WebKit) and gamepad check.
- [ ] Confirm `git status` stays clean with bootstrapped assets present.
