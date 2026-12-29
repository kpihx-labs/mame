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
      artwork for all 194 library entries, including the 12 dump requests.
- [x] Keep Play available per title and add save-file import and export.
- [x] Reopen a Metal Slug mission from an IndexedDB slot across a page reload.
      Export and reimport a file. Verify settings persistence, CRT,
      fullscreen and the mobile touch deck in Chromium.
- [x] Open the library on verified games and add a ZIP drop area and file
      picker with IndexedDB storage, boot-based routing and preview capture.
- [x] Extend verified repacking to byte-order and lane layouts and add
      older MAME and FB Alpha driver metadata.
- [x] Verify 68 boots from 182 local archives. Add Savage Reign and Street
      Hoop through MAME 2000.
- [x] Verify the 84 ExtraMAME ZIPs, import the ten new cartridge archives
      and prepare the Neo Geo and PGM firmware from the local BIOS dumps.
- [x] Verify 78 boots from 192 local archives and artwork for all 204
      catalog entries.
- [x] Verify FB Alpha 2012 Neo Geo in Chromium with the prepared BIOS.
- [ ] Obtain verified local dumps for the cartridge archives still blocked
      by missing bytes or incompatible revisions.
- [ ] Boot-test CPS1/CPS2 specialist cores and FBNeo CPS3/PGM with compatible
      authorized dumps.
- [ ] Resolve the MAME 2010 frontend display after driver initialization and
      confirm interactive gameplay in Chromium.
- [ ] Verify a data-bearing SRAM round trip and support core-private
      arcade NVRAM where needed.
- [ ] Verify frame-exact restoration across the WASM cores. The current
      Chromium check observes the restored scene after the core advances.
- [ ] Verify playback in Firefox and WebKit and test a physical gamepad.
