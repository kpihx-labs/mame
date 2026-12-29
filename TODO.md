# Arcade milestones

- [x] Inventory 181 cartridge archives and two BIOS files, including ZIP
      integrity, CRC32, SHA-1 and source SHA-256 evidence.
- [x] Prepare deterministic local packs with canonical names, verified byte
      layout changes, related-set assembly and recoverable ZIP headers.
- [x] Recover a MAME 2003-Plus firmware pack from the local inventory.
- [x] Pin and cache EmulatorJS, FinalBurn Neo, MAME 2003-Plus and DAT metadata.
- [x] Ship a static library with search, filters, core/BIOS selection and a
      missing-pack diagnostic.
- [x] Validate JSON controls, display, rules, pack references and language
      catalogues. Add settings export and import.
- [x] Implement native and cabinet scaling, CRT display, fullscreen, input
      remapping, touch controls and IndexedDB save slots.
- [x] Inspect ten arcade reference screenshots before UI work. Check desktop
      and narrow layouts in Chromium after implementation.
- [x] Audit all 181 sources and launch all 114 prepared combinations. Verify
      65 booting sources, representing 63 driver IDs.
- [x] Capture interactive Chromium proof sessions and compare with arcade
      references. See the [proof report](research/GAMEPLAY_PROOFS.md) for
      per-title results and paths.
- [x] Check Git hygiene for ROMs, cores, videos, screenshots and reference data.
- [x] Cache and verify local previews for 65/65 runnable and 181/181
      discovered cartridges. Inspect the thumbnail grid and selection banner
      in desktop and mobile Chromium.
- [ ] Obtain verified local dumps for the sources and firmware currently
      blocked by missing bytes or incompatible revisions.
- [ ] Verify playback in Firefox and WebKit and test a physical gamepad.
