# ROM preparation and compatibility

Arcade ZIPs are collections of individual chip dumps. The archive basename
selects a driver, and the loader uses that driver's chip layout and checksums.
A NeoRAGEx filename such as `metalslug1.zip` therefore has two independent
compatibility issues. The standard driver is `mslug`, and the sprite dump
layout varies by core. MAME 2003-Plus expects the existing sprite ordering
for this set. FBNeo accepts the corresponding four entries after swapping
each chip's two halves. These operations are checked per chip.
[Libretro arcade ROM formats](https://docs.libretro.com/guides/arcade-getting-started/)
and [FBNeo ROM requirements](https://docs.libretro.com/library/fbneo/).

Neo Geo layouts can combine program (P), graphics (C), fixed tile (S), sound
program (M) and sample (V) data from different parent or clone archives. Some
later cartridge drivers expect encrypted on-board dumps and perform the
hardware-specific decoding during emulation. The NeoRAGEx archive may
instead carry already-decoded chips, different bank sizes or a patched
program. For those archives the preparation tool compares known decrypted
and bootleg variants where available. A completed match still requires
browser validation. [FinalBurn Neo DAT](https://github.com/libretro/FBNeo/blob/2eec94f03e083dfc961f01ad8be9dad0ce148f1e/dats/FinalBurn%20Neo%20(ClrMame%20Pro%20XML%2C%20Neogeo%20only).dat),
[MAME Neo Geo driver](https://github.com/mamedev/mame/blob/114a5f239188be9cbf965cf0d0085dd7167e6ed0/src/mame/snk/neogeo.cpp).

The MAME 2003-Plus XML snapshot is byte-identical to the XML at commit
`3a72dae`, which the WASM core identifies in Chromium. Newer upstream XML
omits the Neo Geo driver rows present in this snapshot. FBNeo uses the pinned arcade DAT for Neo Geo, CPS, PGM and other drivers.
The CPS1 and CPS2 profiles use the ROM tables from the source revisions of
the respective EmulatorJS forks. The pinned WASM bundles are audited
independently of these metadata checks. [MAME 2003-Plus XML at the core revision](https://github.com/libretro/mame2003-plus-libretro/blob/3a72dae/metadata/mame2003-plus.xml).

## Firmware recovery

Both BIOS-named source files lack ZIP signatures and a valid member table. The
readable `neoturfmasters.zip` carries four independent BIOS dumps. These were
validated by CRC32 and SHA-1.

| Local entry | MAME 2003-Plus target | Verified operation |
| --- | --- | --- |
| `NEO-GEO.ROM` | `sp-s2.sp1` | Rename, 131072 bytes, CRC32 `9036d879` |
| `NG-SM1.ROM` | `mame.sm1` | Rename, 131072 bytes, CRC32 `97cf998b` |
| `NG-SFIX.ROM` | `sfix.sfx` | Rename, 131072 bytes, CRC32 `354029fc` |
| `NG-LO.ROM` | `mamelo.lo` | Keep one of two identical 65536-byte halves, CRC32 `e09e253c` |

The verified 128 KiB zoom dump also matches FBNeo's `000-lo.lo`. Its
`sfix.sfix` and `sm1.sm1` have distinct expected CRC32s, `c2ea0cfd` and
`94416d67`. FBNeo's default BIOS choice can also request `sp-s3.sp1`
(CRC32 `91b64be3`). The 1.3 Universe BIOS program is a BIOS choice with an
expected CRC32 of `b24b44a0`. It depends on the core's separate shared BIOS
components. [MAME 2003-Plus core options](https://docs.libretro.com/library/mame2003_plus/),
[FBNeo driver BIOS definitions](https://github.com/libretro/FBNeo/blob/c8c70ba4858458c44b7200b88a29ebbb48c9bb23/src/burn/drv/neogeo/d_neogeo.cpp).

## Recovery scope and evidence

The preparation report records original byte counts and SHA-256, ZIP
signature offsets where the directory is absent, member CRC information,
failed member offsets, tested driver alternatives and exactly which chip
signatures are absent from the verified pool. Complete ZIP members pass
normal archive integrity checks. For an invalid member table the script
checks every local header candidate and validates its decompression, byte
count and CRC, including deflate data descriptors. An incidental four-byte
signature with an invalid header provides no extractable entry.

The recovery steps include verified renaming, half rotation, extraction of
contiguous banks, mirrored ROM handling, joining adjacent numbered chips
and searching the local parent/clone pool by exact signature. Full
cartridges are written with canonical root entry names. Identified variants
appear in the app with their actual driver and description. Some highly
overlapping sets can be assembled from another revision. Check the
per-chip source and variant before treating an assembled pack as archival
evidence of the original revision.

See [compatibility.json](compatibility.json) for the complete scan and
[BOOT_REPORT.md](BOOT_REPORT.md) for what the WASM cores actually ran.

### Targeted cartridge findings

- Metal Slug 3's 512 KiB fixed-layer input contains a 128 KiB bank with the
  fully decrypted driver's exact signature. The remaining block is its
  1 MiB program chip `256-ph1.p1` (CRC32 `9c42ca85`).
- Metal Slug X has twelve verified chips. The local header for
  `250-c3.rom` starts at byte 22190771. Its 3871420-byte deflate stream
  reaches a terminator but produces 8388700 bytes and CRC32 `a9e1a296`,
  versus expected 8388608 bytes and `fd602019`. No local copy matched.
  A contiguous 92-byte removal and a bounded single-bit deflate token
  repair search yielded no exact match.
- Metal Slug 4 and 5 contain sprite and sample layouts whose signatures
  differ from the original arcade drivers and the published decrypted
  variants. Metal Slug 4's P2 and fixed tile can be identified, and Metal
  Slug 5's fixed tile matches the decrypted variant. Complete programs,
  graphics and audio manifests still require other verified chips.
- KOF 2002's closest match is `kof2k2fd`, with 13 of 14 chips accounted
  for after rebuilding the sample bank layout. The missing chip is
  `265-m1d.m1` (CRC32 `1c661a4b`). The locally supplied `265-m1.rom`
  is also 131072 bytes and has CRC32 `ab9d360e`.
- Of the 69 cartridge sources without valid ZIP entries, 68 contain none
  of the standard local-header, central-directory or end-of-directory
  signatures at any offset. The remaining file, `3countbout.zip`,
  contains a single local-header marker at byte 5583489 followed by an
  invalid header.
