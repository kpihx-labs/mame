# Runtime contract

- The static browser runtime runs a pinned EmulatorJS core from the same
  origin. The application uses JSON manifests for content identity, display,
  input and runtime settings.
- Validation runs before a launch. Cartridge and required firmware ZIPs are
  checked against the manifest and loaded into the isolated WASM filesystem.
  The launcher ranks compatible core candidates and allows a per-game
  override. Save states and exposed SRAM use origin-local IndexedDB and a
  checksummed file format scoped to the selected core, cartridge and BIOS.
- The preparer reads `assets/` and optional local inputs in
  `work/supplementary/`. It writes derived packs under `work/packs/` and
  publishes JSON only after the scan. Cartridge archives remain immutable.
- Driver selection distinguishes cartridge signatures from firmware, and
  checks canonical CRC32 and chip size. Where official SHA-1 is available it
  checks that signature too. Local archive identity, selected variant,
  transformations and chip provenance are recorded in the compatibility
  report.
- `assets/`, `work/`, `target/`, `vendor/` and `refs/` remain out of Git.
  The shell provides a bootstrap diagnostic when no locally prepared files
  are available.
- UI changes require visual research and recorded observations before
  implementation, followed by desktop and narrow browser verification. See
  [VISUAL_RESEARCH.md](VISUAL_RESEARCH.md).
