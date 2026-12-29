# Chromium boot audit

Chromium **161.0.8219.4** verified **78 of 192 local cartridge archives**,
up from 68 of 182. Nine of the ten new ExtraMAME cartridges boot. The
new Neo Geo firmware also unlocks the existing KOF ’99 cartridge and
adds verified core choices for existing Neo Geo titles.

The new verified cartridges are Battle City, Cavenger, Vs. Castlevania,
Vs. Ice Climber, Space Invaders II (Midway), Pac-Man Plus, Pooyan, Robby
Roto and Spiders. The preview resolver covers **204 of 204 catalog entries**.
[New boot captures](../work/mounted-library/extramame-new-boots.png)

| Archive result | Count |
| --- | ---: |
| Booted on at least one core | 78 |
| Complete cartridge, frontend menu on its available route | 1 |
| Identified set with missing exact chips | 28 |
| Readable archive with no supported match | 16 |
| No valid ZIP member recovered | 69 |
| **Total** | **192** |

The audit evaluates 363 cartridge/core combinations. It requires two distinct
rendered frames without a fatal core diagnostic. The default thresholds are
12 quantized colors and 6% lit pixels. Seven visually confirmed low-palette
games have driver-specific thresholds gated by a matching MAME 2003-Plus
driver diagnostic. Known incomplete BIOS combinations
are recorded as skipped unless explicitly probed with `--probe-incomplete`.
The JSON records the package SHA-256, frame measurements and core diagnostics.
[Per-archive audit](boot-audit.json)

| Core | Evaluated combinations | Verified boots |
| --- | ---: | ---: |
| MAME 2003-Plus | 75 | 75 |
| MAME 2000 | 68 | 64 |
| FinalBurn Neo | 56 | 53 |
| FB Alpha 2012 | 50 | 50 |
| FB Alpha 2012 Neo Geo | 49 | 49 |
| MAME 2010 | 65 | 0 |
| FB Alpha 2012 CPS1/CPS2 | 0 | 0 |
| **Total** | **363** | **291** |

## Recovery evidence

| Archive | Evidence |
| --- | --- |
| Baseball Stars 2, Burning Fight, Blue’s Journey | The files have no ZIP central directory, ZIP footer, or recoverable local header. No chip bytes passed ZIP validation. |
| Metal Slug 4 | Fourteen entries are readable. The local program, graphics, and audio revisions still lack required signatures, including the program and graphics entries in the FBNeo and MAME 2003-Plus candidates. |
| Savage Reign | Booted using MAME 2000’s matching sound layout. The later MAME candidate requires an unavailable `059-v2.bin`. |
| Street Hoop | Booted using MAME 2000’s matching fixed tile. The later MAME candidate requires an unavailable `079-s1.bin`. |
| KOF ’99 | FBNeo starts the matching `kof99fd` cartridge with the newly prepared Neo Geo BIOS. |

The preparer checks canonical chip size and CRC, plus SHA-1 where available.
It can rename, split, join, interleave and byte-swap existing verified members
and assemble parent or clone packs from the local inventory. The compatibility
report lists every source ZIP, recovered members, candidate chip gaps and
firmware provenance. [Compatibility evidence](compatibility.json)

## Core and import proofs

- MAME 2000 retains its verified routes for [Savage Reign](../work/browser/previews/mame2000--savagereign.png) and [Street Hoop](../work/browser/previews/mame2000--streethoop.png).
- FB Alpha 2012 starts [Puzzle Bobble](../work/browser/previews/fbalpha2012--puzzlebobble1.png). The new BIOS includes the audio program with CRC32 `94416d67`, and the Neo Geo edition now starts [Metal Slug 1](../work/browser/previews/fbalpha2012_neogeo--metalslug1.png) and [Metal Slug 2](../work/browser/previews/fbalpha2012_neogeo--metalslug2.png).
- MAME 2010 loaded its WASM. Chromium captured the RetroArch quick menu on the matching `suprmrioa` cartridge for Vs. Super Mario Bros. This archive remains unavailable in the verified catalog. [Frontend capture](../work/mounted-library/mame2010--suprmrio-menu-0.png)
- The ZIP importer was exercised with Gridlee in Chromium. It verified the default Playable filter, drag-and-drop, file picker, deduplication, malformed archives, a corrupted member, captured preview, and persistence after reload. [Import captures](../work/proofs/import/contact.png)
- The refreshed Metal Slug 1 player check restored a mission from IndexedDB after reloading Chromium. The exported 1,593,072-byte payload matched the saved state. The restored machine state differed by 645 bytes from the saved scene after frame advance, compared with 82,398 bytes on fresh boot. The core returned zero SRAM bytes. [Saved scene](../work/proofs/player-check/metal-slug-saved.png) · [Restored scene](../work/proofs/player-check/metal-slug-restored.png) · [State measurements](../work/proofs/player-check/result.json)
- FinalBurn Neo gameplay captures use the new Neo Geo firmware. [Metal Slug 1](../work/proofs/metalslug1/gameplay.png) · [Metal Slug 2](../work/proofs/metalslug2/gameplay.png) · [KOF ’99](../work/proofs/kof99/gameplay.png)

## Mounted source check

The mounted NeoRAGEx 5.0 directory supplied **183 ZIPs**, including
`neogeo.zip` and `uni-bios 1.3.zip`. All 183 staged copies have the same
SHA-256 as the corresponding local files. Of these, 110 passed whole-ZIP
validation, 71 were unreadable by the standard ZIP reader, and two had a
damaged member. The affected entries are `250-c3.rom` in Metal Slug X and
`261d-v2.rom` in Sengoku 3. Both BIOS ZIPs are among the unreadable files.
The [ignored inventory](../work/mounted-library/neoragex-audit.json)
contains per-file results.

Metal Slug 1 and 2 retain their MAME 2000 and MAME 2003-Plus routes and also
boot on FBNeo and FB Alpha 2012 Neo Geo.
Metal Slug X, 3, 4 and 5 still have chip gaps for the available cores.
The NeoRAGEx directory contains no Metal Slug 6, Avenging Spirit, Marvel or
19XX dump. It contributed no new bytes to the local game and BIOS inventory.

The user-supplied extracted ExtraMAME 22.3 directory contains **84 ZIPs**.
All passed whole-ZIP integrity checks. Ten new cartridge archives were
staged in `assets/roms/`. The remaining 74 filenames were staged under
`work/supplementary/`, including the Neo Geo and PGM BIOS archives. The
identical `gts1.zip` and `gts1s.zip` entries share one local file. The
existing Gridlee cartridge remains the primary copy.
[Local ExtraMAME inventory](../work/mounted-library/extramame-audit.json)

All **nine** configured firmware dependencies pass preparation. The Neo
Geo BIOS supplies the Asia S3 program as `asia-s3.rom`. Its CRC32
`91b64be3` matches the canonical `sp-s3.sp1` name expected by FBNeo.
The PGM BIOS is ready for FBNeo, MAME 2003-Plus and MAME 2010. The current
inventory contains no complete PGM cartridge to launch.
