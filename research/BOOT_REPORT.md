# Chromium boot audit

**66 of 182 cartridge archives yielded a booting set in Chromium
161.0.8219.4.** These correspond to **65 distinct driver IDs**.
Gridlee booted on both FBNeo and MAME 2003-Plus. Puzzle Bobble booted
as the Taito B-System edition in FBNeo and as the Neo Geo edition in MAME. The audit started all 117 prepared cartridge/core combinations.

| Source archive result | Count |
| --- | ---: |
| Booted on at least one core | 66 |
| Prepared, firmware prevented boot on its only candidate | 1 |
| Identified candidate, exact chips missing | 30 |
| Readable archive, no sufficiently supported driver match | 16 |
| No valid ZIP entries recovered | 69 |
| **Total** | **182** |

| WASM profile | Attempts | Booted | Firmware rejection |
| --- | ---: | ---: | ---: |
| MAME 2003-Plus | 66 | 66 | 0 |
| FinalBurn Neo | 51 | 2 | 49 |
| FB Alpha 2012 CPS1/CPS2 | 0 | 0 | 0 |

Two reconstructed sources boot the parent driver using chips from the
corresponding parent archive. Those are `kof96bootleg.zip` and
`kof97pluss2.zip`. Their original revisions are unverified. The
`realboutfatalfury1.zip` assembly borrowed one byte-identical sample chip
from `fatalfury3.zip`.

KOF ’99 produced a FinalBurn Neo candidate and no complete MAME candidate.
Chromium reported missing firmware for that FBNeo attempt. The original
inventory includes two additional BIOS-named files outside the 182-game
denominator. Both lack valid ZIP structures. MAME's usable firmware came from
the local cartridge inventory.

The harness exercises the app's real launch path. It verifies the cartridge
and firmware checksums, runs the configured WASM and samples its rendered
canvas. A boot needs at least two distinct frames with at least 12
quantized colors and 6% lit pixels, and no fatal core diagnostic. The audit
can send Coin and Start during the observation window. Zed Blade needed the
longer window to produce qualifying frames. Boot coverage is distinct from
the manually reviewed [interactive gameplay proofs](GAMEPLAY_PROOFS.md).

Open [boot-audit.json](boot-audit.json) for all 182 source rows, per-core
attempts, frame dimensions and hashes, timing and core diagnostics.
[compatibility.json](compatibility.json) records the source byte inventory,
chip remaps and rejected candidates.
