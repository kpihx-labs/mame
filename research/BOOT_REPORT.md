# Chromium boot audit

Chromium **161.0.8219.4** verified **68 of 182 local cartridge archives**.
The increase from 66 comes from Savage Reign and Street Hoop on MAME 2000.
Their local program, graphics, and audio chips match its older Neo Geo
driver tables, and its firmware requirements match three verified local
dumps. The launcher prefers the verified core for both games.

| Archive result | Count |
| --- | ---: |
| Booted on at least one core | 68 |
| Complete cartridge, blocked by firmware on the available routes | 1 |
| Identified set with missing exact chips | 28 |
| Readable archive with no supported match | 16 |
| No valid ZIP member recovered | 69 |
| **Total** | **182** |

The audit evaluates 333 cartridge/core combinations. Its boot criterion is
two distinct rendered frames with at least 12 quantized colors and 6% lit
pixels, without a fatal core diagnostic. Known incomplete BIOS combinations
are recorded as skipped unless explicitly probed with `--probe-incomplete`.
The JSON records the package SHA-256, frame measurements and core diagnostics.
[Per-archive audit](boot-audit.json)

| Core | Evaluated combinations | Verified boots |
| --- | ---: | ---: |
| MAME 2003-Plus | 66 | 66 |
| MAME 2000 | 62 | 62 |
| FinalBurn Neo | 51 | 2 |
| FB Alpha 2012 | 50 | 1 |
| FB Alpha 2012 Neo Geo | 49 | 0 |
| MAME 2010 | 55 | 0 |
| FB Alpha 2012 CPS1/CPS2 | 0 | 0 |

## Recovery evidence

| Archive | Evidence |
| --- | --- |
| Baseball Stars 2, Burning Fight, Blue’s Journey | The files have no ZIP central directory, ZIP footer, or recoverable local header. No chip bytes passed ZIP validation. |
| Metal Slug 4 | Fourteen entries are readable. The local program, graphics, and audio revisions still lack required signatures, including the program and graphics entries in the FBNeo and MAME 2003-Plus candidates. |
| Savage Reign | Booted using MAME 2000’s matching sound layout. The later MAME candidate requires an unavailable `059-v2.bin`. |
| Street Hoop | Booted using MAME 2000’s matching fixed tile. The later MAME candidate requires an unavailable `079-s1.bin`. |
| KOF ’99 | A complete cartridge candidate exists, but its compatible route requires different Neo Geo firmware. |

The preparer checks canonical chip size and CRC, plus SHA-1 where available.
It can rename, split, join, interleave and byte-swap existing verified members
and assemble parent or clone packs from the local inventory. The compatibility
report lists every source ZIP, recovered members, candidate chip gaps and
firmware provenance. [Compatibility evidence](compatibility.json)

## Legacy core and import proofs

- MAME 2000 started both newly playable games. [Savage Reign](../work/browser/previews/mame2000--savagereign.png) · [Street Hoop](../work/browser/previews/mame2000--streethoop.png)
- FB Alpha 2012 started Puzzle Bobble. The Neo Geo edition loaded its WASM and rejected the Metal Slug probe because the BIOS sound program with CRC32 `94416d67` was missing. [Puzzle Bobble](../work/browser/previews/fbalpha2012--puzzlebobble1.png)
- MAME 2010 loaded its WASM and initialized the Gridlee and Puzzle Bobble drivers. Chromium saw low-detail frontend frames instead of gameplay, so both results remain unverified. Its other 53 candidates lack verified Neo Geo firmware.
- The ZIP importer was exercised with Gridlee in Chromium. It verified the default Playable filter, drag-and-drop, file picker, deduplication, malformed archives, a corrupted member, captured preview, and persistence after reload. [Import captures](../work/proofs/import/contact.png)

## Mounted source check

The mounted NeoRAGEx 5.0 directory supplied **183 ZIPs**, including
`neogeo.zip` and `uni-bios 1.3.zip`. All 183 staged copies have the same
SHA-256 as the corresponding local files. Of these, 110 passed whole-ZIP
validation, 71 were unreadable by the standard ZIP reader, and two had a
damaged member. The affected entries are `250-c3.rom` in Metal Slug X and
`261d-v2.rom` in Sengoku 3. Both BIOS ZIPs are among the unreadable files.
The [ignored inventory](../work/mounted-library/neoragex-audit.json)
contains per-file results.

Metal Slug 1 and 2 have verified routes through MAME 2000 and MAME 2003-Plus.
Metal Slug X, 3, 4 and 5 still have chip gaps for the available cores.
The NeoRAGEx directory contains no Metal Slug 6, Avenging Spirit, Marvel or
19XX dump. It contributed no new bytes to the local game and BIOS inventory.

The ExtraMAME 22.3 RAR has encrypted headers. Both 7-Zip and UnRAR require
the archive password to enumerate its members. Its contents are pending a
known password or a decrypted copy.
