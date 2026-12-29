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
- [x] Pin FB Alpha 2012 CPS1/CPS2 and cover arcade-wide matches through FBNeo
      and MAME 2003-Plus. Route automatically, with per-game core selection.
- [x] Verify 66 boots from 182 local archives. Add playable Gridlee and
      artwork for all 193 library entries, including the 11 dump requests.
- [x] Keep Play available per title and add save-file import and export.
- [x] Reopen a Metal Slug mission from an IndexedDB slot across a page reload.
      Export and reimport a file. Verify settings persistence, CRT,
      fullscreen and the mobile touch deck in Chromium.
- [ ] Obtain verified local dumps for the sources and firmware currently
      blocked by missing bytes or incompatible revisions.
- [ ] Boot-test CPS1/CPS2 specialist cores and FBNeo CPS3/PGM with compatible
      authorized dumps.
- [ ] Verify a data-bearing SRAM round trip and support core-private
      arcade NVRAM where needed.
- [ ] Verify frame-exact restoration across the WASM cores. The current
      Chromium check observes the restored scene after the core advances.
- [ ] Verify playback in Firefox and WebKit and test a physical gamepad.
