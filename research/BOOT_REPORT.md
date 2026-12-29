# Chromium boot audit

**65 of 181 cartridge archives yielded a booting set in Chromium
161.0.8219.4.** These correspond to **63 distinct driver IDs**.
All successful runs used MAME 2003-Plus. The audit started all 114
prepared cartridge/core combinations.

| Source archive result | Count |
| --- | ---: |
| Booted on at least one core | 65 |
| Prepared, firmware prevented boot on its only candidate | 1 |
| Identified candidate, exact chips missing | 28 |
| Readable archive, no sufficiently supported driver match | 18 |
| No valid ZIP entries recovered | 69 |
| **Total** | **181** |

| WASM profile | Attempts | Booted | Firmware rejection |
| --- | ---: | ---: | ---: |
| MAME 2003-Plus | 65 | 65 | 0 |
| FinalBurn Neo | 49 | 0 | 49 |

Two reconstructed sources boot the parent driver using chips from the
corresponding parent archive. Those are `kof96bootleg.zip` and
`kof97pluss2.zip`. Their original revisions are unverified. The
`realboutfatalfury1.zip` assembly borrowed one byte-identical sample chip
from `fatalfury3.zip`.

KOF ’99 produced a FinalBurn Neo candidate and no complete MAME candidate.
Chromium reported missing firmware for that FBNeo attempt. The original
inventory includes two additional BIOS-named files outside the 181-game
denominator. Both lack valid ZIP structures. MAME's usable firmware came from
the local cartridge inventory.

The harness exercises the app's real launch path. It verifies the cartridge
and firmware checksums, runs the configured WASM and samples its rendered
canvas. A boot needs at least two distinct frames with at least 12
quantized colors and 6% lit pixels, and no fatal core diagnostic. The audit
can send Coin and Start during the observation window. Zed Blade needed the
longer window to produce qualifying frames. Boot coverage is distinct from
the manually reviewed [interactive gameplay proofs](GAMEPLAY_PROOFS.md).

Open [boot-audit.json](boot-audit.json) for all 181 source rows, per-core
attempts, frame dimensions and hashes, timing and core diagnostics.
[compatibility.json](compatibility.json) records the source byte inventory,
chip remaps and rejected candidates.
