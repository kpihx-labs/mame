#!/usr/bin/env python3
"""Build deterministic arcade packs from verified bytes in local ZIPs."""
from __future__ import annotations

import argparse
from array import array
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
import json
import mmap
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
import zlib

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config"
MAX_CHIP = 64 * 1024 * 1024
LOCAL = struct.Struct("<4s5H3I2H")
LOCAL_MAGIC = b"PK\x03\x04"
SIGNATURES = (LOCAL_MAGIC, b"PK\x01\x02", b"PK\x05\x06")
SAFE_ID = re.compile(r"[a-z0-9][a-z0-9_-]*\Z")
SAFE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._+() -]*\Z")
NUMBERED = re.compile(r"(.*?)([0-9]+)(\.[A-Za-z0-9]+)\Z")


def confined(value, folder):
    path = (ROOT / value).resolve()
    if not path.is_relative_to(ROOT / folder):
        raise ValueError(f"{value} must resolve inside {folder}/")
    return path


@contextmanager
def atomic_file(path, mode="w"):
    kwargs = {"encoding": "utf-8"} if mode == "w" else {}
    stream = tempfile.NamedTemporaryFile(mode=mode, dir=path.parent, delete=False, **kwargs)
    temporary = Path(stream.name)
    try:
        with stream:
            yield stream
        temporary.replace(path)
        path.chmod(0o644)
    finally:
        temporary.unlink(missing_ok=True)


def json_write(path, data):
    with atomic_file(path) as output:
        json.dump(data, output, indent=2, ensure_ascii=False)
        output.write("\n")


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


@dataclass(frozen=True)
class Chip:
    name: str
    size: int
    crc: int
    sha1: str = ""

    @property
    def key(self):
        return self.size, self.crc

    def summary(self):
        return {"name": self.name, "size": self.size, "crc32": f"{self.crc:08x}",
                **({"sha1": self.sha1} if self.sha1 else {})}


@dataclass(frozen=True)
class Member:
    source: Path
    name: str
    index: int
    offset: int | None = None
    joined: tuple[Member, ...] = ()

    def read(self):
        if self.joined:
            return b"".join(member.read() for member in self.joined)
        if self.offset is None:
            with zipfile.ZipFile(self.source) as archive:
                return archive.read(archive.infolist()[self.index])
        with self.source.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
            return read_local(data, self.offset)[1]


@dataclass(frozen=True)
class Match:
    member: Member
    operation: str
    digest: str

    def bytes(self):
        return transform(self.member.read(), self.operation)

    def summary(self, chip):
        return {**chip.summary(), "sha1": self.digest, "source": self.member.source.name,
                "entry": self.member.name, "transform": self.operation,
                **({"localHeaderOffset": self.member.offset} if self.member.offset is not None else {})}


@dataclass
class Driver:
    id: str
    title: str
    year: str
    parent: str
    chips: tuple[Chip, ...]
    video: dict
    firmware: str | None = None
    family: str = "arcade"


def chip_record(record):
    name = record["name"]
    size = int(record["size"])
    crc = int(record["crc"], 16)
    digest = record.get("sha1", "").lower()
    if not SAFE_NAME.fullmatch(name) or not 0 < size <= MAX_CHIP:
        raise ValueError(f"Invalid ROM record {name!r}, size {size}")
    if digest and not re.fullmatch(r"[a-f0-9]{40}", digest):
        raise ValueError(f"Invalid SHA-1 for {name!r}")
    return Chip(name, size, crc, digest)


ROM_TABLE = re.compile(r"BurnRomInfo\s+(\w+)RomDesc\s*\[\s*\]\s*=\s*\{(.*?)\n\s*\};", re.S)
ROM_ENTRY = re.compile(r'\{\s*"([^"]+)"\s*,\s*(0x[0-9a-f]+)\s*,\s*(0x[0-9a-f]+)\s*,\s*([^}]+)}', re.I)


def source_tables(path):
    source = path.read_text(encoding="utf-8", errors="replace")
    logical_lines = source.replace("\\\n", "")
    macros = {key: body for key, body in re.findall(r"^#define[ \t]+(\w+)[ \t]+([^\n]*)", logical_lines, re.M)
              if ROM_ENTRY.search(body)}
    tables = {name: ROM_ENTRY.findall(re.sub(r"^\s*(\w+)\s*$", lambda match: macros.get(match[1], match[0]),
                                             body, flags=re.M))
              for name, body in ROM_TABLE.findall(source)}
    return source, tables


def source_catalog(path, family, definitions):
    source, tables = source_tables(path)
    firmware = next(iter(definitions), None)
    bios = {name: {chip_record({"name": chip, "size": int(size, 16), "crc": crc})
                   for chip, size, crc, _ in tables.get(name, ()) if int(crc, 16)}
            for name in definitions}
    drivers = []
    for body in re.findall(r"struct BurnDriver\s+\w+\s*=\s*\{(.*?)\n\s*\};", source, re.S):
        header = re.match(r'\s*"([^"]+)"\s*,\s*(NULL|"[^"]+")\s*,[^\n]*"([^"]+)"\s*,\s*"([^"]+)', body)
        table = re.search(r"\b(\w+)RomInfo\s*,", body)
        video = re.search(r",\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*$", body)
        if not (header and table and video and "BDF_GAME_WORKING" in body):
            continue
        name, parent, year, title = header.groups()
        chips = tuple(chip_record({"name": chip, "size": int(size, 16), "crc": crc})
                      for chip, size, crc, flags in tables.get(table[1], ())
                      if int(crc, 16) and not re.search(r"BRF_(OPT|NODUMP)\b", flags))
        if chips:
            drivers.append(Driver(name, title.split(r"\0")[0], year, "" if parent == "NULL" else parent.strip('"'),
                                  chips, dict(zip(("width", "height", "aspectx", "aspecty"), map(int, video.groups()))),
                                  firmware=firmware, family=family))
    if not drivers:
        raise ValueError(f"No working drivers found in {path.name}")
    return sorted(drivers, key=lambda driver: driver.id), bios


def driver_catalog(path, profile):
    if "driverSource" in profile:
        return source_catalog(path, profile.get("family", profile["id"]), profile.get("firmwares", {}))
    if "driverSources" in profile:
        drivers, bios = [], {}
        for entry in profile["driverSources"]:
            family = entry["family"]
            rows, firmware = source_catalog(confined(entry["path"], "vendor"), family,
                                            profile.get("firmwares", {}) if family == "neogeo" else {})
            drivers.extend(rows)
            bios.update(firmware)
        return drivers, bios
    root = ET.parse(path).getroot()
    nodes = {node.attrib["name"]: node for node in root if node.tag in {"game", "machine"}}
    definitions = profile.get("firmwares", {})
    bios = {}
    for name, definition in definitions.items():
        rows = nodes[name].findall("rom")
        bios[name] = {chip_record(row.attrib) for row in rows
                      if row.get("crc") and int(row.get("size", "0"))}
        bios[name].update(chip_record(record) for record in definition.get("extra", ()))
    bios_keys = {name: {c.key for c in chips} for name, chips in bios.items()}
    bios_names = {name for name, node in nodes.items() if node.get("isbios") == "yes" or node.get("runnable") == "no"}
    optional = set()
    if profile.get("optionalSource"):
        _, tables = source_tables(confined(profile["optionalSource"], "vendor"))
        optional = {(chip, int(size, 16), int(crc, 16)) for rows in tables.values()
                    for chip, size, crc, flags in rows if re.search(r"BRF_(OPT|NODUMP)\b", flags)}
    drivers = []
    for name, node in nodes.items():
        if name in bios_names or not SAFE_ID.fullmatch(name) or node.findall("disk"):
            continue
        lineage = set()
        current = name
        while current in nodes and current not in lineage:
            lineage.add(current)
            current = nodes[current].get("romof") or nodes[current].get("cloneof")
        needed = lineage & bios_names
        if needed - definitions.keys():
            continue
        sourcefile = node.get("sourcefile", "")
        family = next((family for family in ("neogeo", "cps1", "cps2", "cps3", "pgm") if family in sourcefile), "arcade")
        firmware = next(iter(needed), None)
        for candidate in definitions:
            if candidate == family:
                firmware = candidate
        if family == "arcade" and firmware:
            family = firmware
        records = [r for r in node.findall("rom")
                 if r.get("crc") and int(r.get("size", "0")) and r.get("status") != "nodump"
                 and r.get("optional") != "yes"]
        if any(not SAFE_NAME.fullmatch(r.get("name", "")) or int(r.get("size")) > MAX_CHIP for r in records):
            continue
        items = [chip_record(r.attrib) for r in records]
        chips = tuple(c for c in items if c.key not in bios_keys.get(firmware, ())
                      and (family != "cps1" or (c.name, c.size, c.crc) not in optional))
        if not chips:
            continue
        display = node.find("video")
        if display is None:
            display = node.find("display")
        video = {}
        if display is not None:
            for field in ("width", "height", "aspectx", "aspecty"):
                if display.get(field, "").isdigit() and int(display.get(field)):
                    video[field] = int(display.get(field))
        drivers.append(Driver(name, node.findtext("description") or name, node.findtext("year") or "",
                              node.get("cloneof", ""), chips, video, firmware, family))
    return sorted(drivers, key=lambda driver: driver.id), bios


def transform(data, operation):
    if operation == "identity":
        return data
    middle = len(data) // 2
    if operation == "halves":
        return data[middle:] + data[:middle]
    if operation in ("swap16", "swap32"):
        words = array("H" if operation == "swap16" else "I", data)
        words.byteswap()
        return words.tobytes()
    if operation in ("even-first", "odd-first"):
        first = int(operation == "odd-first")
        return data[first::2] + data[1 - first::2]
    if operation in ("interleave", "interleave-reversed"):
        output = bytearray(len(data))
        first = int(operation == "interleave-reversed")
        output[first::2], output[1-first::2] = data[:middle], data[middle:]
        return bytes(output)
    if operation == "even-lane":
        return data[::2]
    if operation == "odd-lane":
        return data[1::2]
    if operation == "first-half":
        return data[:middle]
    if operation == "second-half":
        return data[middle:]
    if operation == "duplicate":
        return data + data
    if operation.startswith("slice:"):
        offset, size = map(int, operation.removeprefix("slice:").split(":"))
        return data[offset:offset + size]
    raise ValueError(f"Unknown byte layout {operation}")


def inflate(data, start, end, size):
    decoder = zlib.decompressobj(-15)
    payload = decoder.decompress(data[start:end], size + 1)
    if not decoder.eof or len(payload) > size:
        raise ValueError("Incomplete or oversized DEFLATE stream")
    return payload, end - len(decoder.unused_data)


def read_local(data, offset):
    magic, _, flags, method, _, _, crc, compressed, length, namesize, extra = LOCAL.unpack_from(data, offset)
    start = offset + LOCAL.size + namesize + extra
    if (magic != LOCAL_MAGIC or flags & 1 or method not in (0, 8)
            or not 0 < namesize <= 512 or start >= len(data) or length > MAX_CHIP):
        raise ValueError("Invalid or unsupported local header")
    name = data[offset + LOCAL.size:offset + LOCAL.size + namesize].decode("utf-8" if flags & 2048 else "cp437")
    if flags & 8:
        if method != 8:
            raise ValueError("Unbounded stored member")
        payload, end = inflate(data, start, min(len(data), start + MAX_CHIP), MAX_CHIP)
        descriptor = end + 4 if data[end:end + 4] == b"PK\x07\x08" else end
        crc, compressed, length = struct.unpack_from("<3I", data, descriptor)
        if end - start != compressed:
            raise ValueError("ZIP data descriptor size mismatch")
    else:
        end = start + compressed
        if compressed > MAX_CHIP or end > len(data):
            raise ValueError("Truncated local member")
        if method == 0:
            payload = data[start:end]
        else:
            payload, stream_end = inflate(data, start, end, length)
            if stream_end != end:
                raise ValueError("Trailing bytes in local member")
    if len(payload) != length or zlib.crc32(payload) != crc:
        raise ValueError("Local member CRC or length mismatch")
    return name, payload


def inventory(path, known, sha_catalog, mirror_sizes):
    hits = defaultdict(list)
    stat = path.stat()
    evidence = {"source": path.name, "bytes": stat.st_size, "sha256": sha256(path),
                "members": 0, "validEntries": 0, "localEntries": 0, "errors": []}

    numbered = {}
    evidence["observedEntries"] = []

    def observe(member, data, operation):
        size = len(data)
        crc = zlib.crc32(data)
        if crc not in known.get(size, ()):
            return
        digest = hashlib.sha1(data).hexdigest()
        expected = sha_catalog.get(crc)
        if expected and digest not in expected:
            evidence["errors"].append({"entry": member.name, "error": "MAME SHA-1 mismatch",
                                       "operation": operation, "sha1": digest})
            return
        hits[size, crc].append(Match(member, operation, digest))

    def collect(member, payload):
        evidence["validEntries"] += 1
        size = len(payload)
        crc = zlib.crc32(payload)
        evidence["observedEntries"].append({"name": member.name, "size": size, "crc32": f"{crc:08x}"})
        if size in known:
            observe(member, payload, "identity")
            if size >= 2 and size % 2 == 0:
                for operation in ("halves", "swap16", "even-first", "odd-first", "interleave", "interleave-reversed"):
                    observe(member, transform(payload, operation), operation)
                if size % 4 == 0:
                    observe(member, transform(payload, "swap32"), "swap32")
        if size >= 2 and size % 2 == 0 and size // 2 in known:
            observe(member, transform(payload, "first-half"), "first-half")
            observe(member, transform(payload, "second-half"), "second-half")
            observe(member, transform(payload, "even-lane"), "even-lane")
            observe(member, transform(payload, "odd-lane"), "odd-lane")
        if size >= 4 and size % 4 == 0 and size // 4 in known:
            quarter = size // 4
            for offset in range(0, size, quarter):
                observe(member, payload[offset:offset + quarter], f"slice:{offset}:{quarter}")
        if size * 2 in known and size in mirror_sizes:
            observe(member, transform(payload, "duplicate"), "duplicate")
        name = NUMBERED.fullmatch(member.name.lower())
        if name and size * 2 in known and size <= MAX_CHIP // 2:
            prefix, index, extension = name.groups()
            numbered[prefix, int(index), extension, size] = member, crc

    def concatenate():
        for (prefix, index, extension, size), (left, left_crc) in sorted(numbered.items()):
            adjacent = numbered.get((prefix, index + 1, extension, size))
            if not adjacent:
                continue
            right, _ = adjacent
            left_bytes, right_bytes = left.read(), right.read()
            combined = Member(path, f"{left.name} + {right.name}", 0, joined=(left, right))
            payload = left_bytes + right_bytes
            observe(combined, payload, "identity")
            for operation in ("halves", "interleave", "interleave-reversed"):
                observe(combined, transform(payload, operation), operation)

    offsets = set()
    try:
        with zipfile.ZipFile(path) as archive:
            items = archive.infolist()
            evidence["container"] = "central-directory"
            evidence["members"] = len(items)
            for index, info in enumerate(items):
                if info.is_dir():
                    continue
                try:
                    if info.file_size > MAX_CHIP:
                        raise ValueError("Member exceeds chip size limit")
                    collect(Member(path, info.filename, index), archive.read(info))
                    offsets.add(info.header_offset)
                except (ValueError, RuntimeError, NotImplementedError, zipfile.BadZipFile, zlib.error, OSError) as exc:
                    evidence["errors"].append({"entry": info.filename, "offset": info.header_offset, "error": str(exc)})
    except (zipfile.BadZipFile, OSError, UnicodeError) as exc:
        evidence["container"] = "invalid-central-directory"
        evidence["errors"].append({"error": str(exc)})
    if path.stat().st_size and (evidence["container"] != "central-directory" or evidence["errors"]):
        with path.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
            evidence["zipSignatures"] = {signature.hex(): {"first": data.find(signature), "last": data.rfind(signature)}
                                         for signature in SIGNATURES}
            cursor = data.find(LOCAL_MAGIC)
            while cursor >= 0:
                if cursor not in offsets:
                    try:
                        name, payload = read_local(data, cursor)
                        collect(Member(path, name, 0, cursor), payload)
                        evidence["localEntries"] += 1
                    except (ValueError, struct.error, zlib.error) as exc:
                        evidence["errors"].append({"offset": cursor, "error": str(exc)})
                cursor = data.find(LOCAL_MAGIC, cursor + 4)
    concatenate()
    evidence["recognizedMembers"] = len({hit.member for group in hits.values() for hit in group})
    return hits, evidence


def init_inventory(known, sha_catalog, mirror_sizes):
    global inventory_metadata
    inventory_metadata = known, sha_catalog, mirror_sizes


def scan_source(path):
    return inventory(path, *inventory_metadata)


def pick(chip, available):
    return next((match for match in available.get(chip.key, ()) if not chip.sha1 or match.digest == chip.sha1), None)


def pack(output, name, items, *, storage=None):
    fingerprint = hashlib.sha256()
    for chip, hit in items:
        fingerprint.update(f"{chip.name}\0{chip.size}\0{hit.digest}\n".encode())
    key = (name, fingerprint.hexdigest())
    if storage is not None and key in storage:
        return storage[key]
    target = output / key[1][:24] / (name + ".zip")
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        try:
            with zipfile.ZipFile(target) as archive:
                existing = [(i.filename, i.file_size, i.CRC) for i in archive.infolist()]
                expected = [(chip.name, chip.size, chip.crc) for chip, _ in items]
                intact = existing == expected and all(
                    hashlib.sha1(archive.read(chip.name)).hexdigest() == hit.digest for chip, hit in items
                )
            if intact:
                archive = {"path": target.relative_to(ROOT).as_posix(), "sha256": sha256(target), "bytes": target.stat().st_size}
                if storage is not None:
                    storage[key] = archive
                return archive
        except (zipfile.BadZipFile, zlib.error, OSError):
            pass
    if not target.resolve().is_relative_to(output.resolve()):
        raise ValueError(f"Pack path escapes the configured output: {target.name}")
    with atomic_file(target, "w+b") as output_file:
        with zipfile.ZipFile(output_file, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
            for chip, hit in items:
                payload = hit.bytes()
                if (len(payload) != chip.size or zlib.crc32(payload) != chip.crc
                        or hashlib.sha1(payload).hexdigest() != hit.digest):
                    raise ValueError(f"Input bytes changed during the scan: {hit.member.source.name}/{hit.member.name}")
                info = zipfile.ZipInfo(chip.name)
                info.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(info, payload, compresslevel=1)
    archive = {"path": target.relative_to(ROOT).as_posix(), "sha256": sha256(target), "bytes": target.stat().st_size}
    if storage is not None:
        storage[key] = archive
    return archive


def match_drivers(drivers, own, pool, preferred):
    ranked = []
    for driver in drivers:
        local = [pick(chip, own) for chip in driver.chips]
        count = sum(hit is not None for hit in local)
        if not count and driver.id != preferred:
            continue
        exact = count == len(driver.chips)
        shared = count / len(driver.chips)
        plausible = exact or (count >= 3 and shared >= 0.6)
        if not plausible and driver.id != preferred:
            continue
        hits = [hit or pick(chip, pool) for chip, hit in zip(driver.chips, local)]
        missing = [chip.summary() for chip, hit in zip(driver.chips, hits) if hit is None]
        native = sum(hit is not None and hit.operation == "identity" for hit in local)
        # Favor this archive's complete sets and the strongest local evidence before
        # selecting a candidate whose remaining chips were found in related sets.
        rank = (exact, not missing, driver.id == preferred, shared, count, native)
        ranked.append((rank, driver, hits, missing, count))
    return sorted(ranked, key=lambda candidate: candidate[0], reverse=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory-only", action="store_true", help="Report verified matches without writing pack ZIPs or config")
    parser.add_argument("--previews", action="store_true", help="Resolve and cache arcade artwork after the pack build")
    parser.add_argument("--workers", type=int, default=min(4, os.cpu_count() or 1), help="Independent ZIP readers")
    args = parser.parse_args()
    if args.inventory_only and args.previews:
        parser.error("--previews requires a manifest build")
    if not 1 <= args.workers <= 8:
        parser.error("--workers must be between 1 and 8")
    settings = json.loads((CONFIG / "prepare.json").read_text())
    if settings.get("schemaVersion") != 1:
        raise ValueError("prepare.json: unsupported schemaVersion")
    source = confined(settings["source"], "assets")
    output = confined(settings["output"], "work")
    report_dir = confined(settings["report"], "research")
    report_dir.mkdir(exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    supplementary = confined(settings["supplementary"], "work")
    inputs = sorted(source.glob("*.zip"))
    if not inputs:
        parser.error(f"No ZIPs in {settings['source']}")
    firmware_archives = set(settings["firmwareArchives"])
    slugs = {path: re.sub(r"[^a-z0-9_-]+", "-", path.stem.lower()).strip("-_") or "pack" for path in inputs}
    slug_counts = Counter(slugs.values())
    for path, slug in slugs.items():
        if slug_counts[slug] > 1:
            slugs[path] = slug + "-" + hashlib.sha256(path.name.encode()).hexdigest()[:12]
    known = defaultdict(set)
    profiles = []
    all_hashes = set()
    runtime = json.loads((CONFIG / "core.json").read_text())
    for profile in settings["profiles"]:
        key = profile["id"]
        if not SAFE_ID.fullmatch(key) or key not in runtime["profiles"] or not all(
            SAFE_ID.fullmatch(firmware) for firmware in profile.get("firmwares", {})
        ):
            raise ValueError(f"Invalid build profile {key!r}")
        spec = profile.get("dat") or profile.get("driverSource") or profile["driverSources"][0]["path"]
        dat = confined(spec, "vendor")
        drivers, bios = driver_catalog(dat, profile)
        sets = {chip for driver in drivers for chip in driver.chips}
        sets.update(chip for entries in bios.values() for chip in entries)
        all_hashes.update(chip.crc for chip in sets)
        for chip in sets:
            known[chip.size].add(chip.crc)
        digest = sha256(dat)
        if "driverSources" in profile:
            hashes = [sha256(confined(entry["path"], "vendor")) for entry in profile["driverSources"]]
            digest = hashlib.sha256("".join(hashes).encode()).hexdigest()
        profiles.append((profile, drivers, bios, digest))
    mame = confined(settings["sha1Source"], "vendor").read_text()
    sha_catalog = defaultdict(set)
    for crc, digest in re.findall(r"CRC\(([a-fA-F0-9]{8})\)\s+SHA1\(([a-fA-F0-9]{40})\)", mame):
        number = int(crc, 16)
        if number in all_hashes:
            sha_catalog[number].add(digest.lower())

    mirror_sizes = {chip.size // 2 for _, _, bios, _ in profiles for entries in bios.values()
                    for chip in entries if chip.size % 2 == 0}
    sources = {}
    pool = defaultdict(list)
    supplementary_inputs = sorted(supplementary.glob("*.zip"))
    paths = [*inputs, *supplementary_inputs]
    for path in paths:
        if not path.resolve().is_relative_to(source if path in inputs else supplementary):
            raise ValueError(f"Input symlink escapes inventory: {path.name}")
    with ProcessPoolExecutor(max_workers=args.workers, initializer=init_inventory,
                             initargs=(known, sha_catalog, mirror_sizes)) as executor:
        for path, (own, evidence) in zip(paths, executor.map(scan_source, paths)):
            sources[path] = own, evidence
            for key, hits in own.items():
                pool[key].extend(hits)
            print(f"{path.name}: {evidence['recognizedMembers']} recognized entries", flush=True)

    manifest = {"schemaVersion": 1, "root": settings["output"], "dependencies": [], "packs": []}
    report = {"schemaVersion": 1, "sources": [sources[p][1] for p in inputs if p.name not in firmware_archives],
              "supplementarySources": [sources[p][1] for p in supplementary_inputs], "profiles": {}}
    storage = {}
    for profile, drivers, bios, dat_digest in profiles:
        key = profile["id"]
        deps = {}
        info = {"datSha256": dat_digest, "driverCount": len(drivers), "firmwares": {}, "archives": []}
        for firmware, definition in profile.get("firmwares", {}).items():
            dep = key if firmware == "neogeo" else f"{key}-{firmware}"
            deps[firmware] = dep
            selection = {c.name: (c, match) for c in sorted(bios[firmware], key=lambda c: (c.name, c.crc))
                         if (match := pick(c, pool))}
            needed = set(definition["required"]) - selection.keys()
            options = definition.get("options", [])
            boot_options = [option for option in options if option["member"] in selection]
            if options and not boot_options:
                needed.update(option["member"] for option in options)
            firmware_pack = pack(output / key, firmware, list(selection.values()), storage=storage) if selection and not args.inventory_only else {}
            readiness = "ready" if not needed else "missing-firmware"
            manifest["dependencies"].append({"id": dep, "profile": key, "status": readiness, "missing": sorted(needed),
                                             "options": boot_options, **firmware_pack})
            evidence = {"required": definition["required"], "available": [hit.summary(chip) for chip, hit in selection.values()],
                        "missing": sorted(needed), "usableBootOption": not options or bool(boot_options), "pack": firmware_pack}
            info["firmwares"][firmware] = evidence
            if firmware == "neogeo":
                info["firmware"] = evidence
        report["profiles"][key] = info
        indexed = defaultdict(set)
        by_id = {driver.id: driver for driver in drivers}
        for driver in drivers:
            for chip in driver.chips:
                if chip.key in pool:
                    indexed[chip.key].add(driver.id)
        for path in inputs:
            if path.name in firmware_archives:
                continue
            own, evidence = sources[path]
            preferred = profile.get("preferred", {}).get(path.name, path.stem.lower())
            identities = {preferred} if preferred in by_id else set()
            for signature in own:
                identities.update(indexed[signature])
            candidates = match_drivers((by_id[name] for name in sorted(identities)), own, pool, preferred)
            entry = {"source": path.name, "status": "unrecognized" if evidence["validEntries"] else "unreadable-archive"}
            info["archives"].append(entry)
            if not candidates or not evidence["validEntries"]:
                continue
            entry["candidates"] = [{"driver": driver.id, "title": driver.title, "localChips": count,
                                    "chipCount": len(driver.chips), "missing": missing}
                                   for _, driver, _, missing, count in candidates[:4]]
            rank, driver, hits, missing, _ = candidates[0]
            entry.update(driver=driver.id, status="missing-chips" if missing else "matched")
            if missing:
                continue
            tied = [candidate for candidate in candidates if candidate[0] == rank]
            if len(tied) > 1:
                entry["status"] = "ambiguous-driver"
                continue
            items = list(zip(driver.chips, hits))
            entry["chips"] = [hit.summary(chip) for chip, hit in items]
            if args.inventory_only:
                continue
            archive = pack(output / key, driver.id, items, storage=storage)
            entry["pack"] = archive
            manifest["packs"].append({"id": key + "--" + slugs[path], "driver": driver.id, "title": driver.title,
                                      "source": path.name, "profile": key, "dependency": deps.get(driver.firmware),
                                      "family": driver.family,
                                      "year": driver.year, "parent": driver.parent, "video": driver.video, **archive})
        info["counts"] = dict(sorted(Counter(row["status"] for row in info["archives"]).items()))
    report["firmwareSources"] = [sources[p][1] for p in inputs if p.name in firmware_archives]
    json_write(report_dir / "compatibility.json", report)
    if not args.inventory_only:
        imports = defaultdict(dict)
        for profile, drivers, _, _ in profiles:
            for driver in drivers:
                imports[driver.id][profile["id"]] = {
                    "title": driver.title, "year": driver.year, "parent": driver.parent,
                    "family": driver.family, "firmware": driver.firmware, "video": driver.video,
                }
        with atomic_file(ROOT / "work" / "import-index.json") as index:
            json.dump(imports, index, ensure_ascii=False, separators=(",", ":"))
        manifest_path = CONFIG / "packs.json"
        if manifest_path.is_file():
            previous = json.loads(manifest_path.read_text())
            current_sources = {item["source"] for item in report["sources"]}
            manifest["catalog"] = [row for row in previous.get("catalog", [])
                                   if row["source"] in current_sources or row.get("inputNeeded")]
            old_packs = {row["id"]: row for row in previous.get("packs", [])}
            old_deps = {row["id"]: row for row in previous.get("dependencies", [])}
            new_deps = {row["id"]: row for row in manifest["dependencies"]}
            for row in manifest["packs"]:
                old = old_packs.get(row["id"], {})
                old_dep = old_deps.get(old.get("dependency"), {})
                new_dep = new_deps.get(row["dependency"], {})
                if (old.get("sha256") == row["sha256"] and old.get("dependency") == row["dependency"]
                        and old_dep.get("sha256") == new_dep.get("sha256")
                        and old_dep.get("status") == new_dep.get("status") and "verified" in old):
                    row["verified"] = old["verified"]
        json_write(manifest_path, manifest)
    for key, info in report["profiles"].items():
        print(key, info["counts"], "missing firmware:",
              {name: data["missing"] for name, data in info["firmwares"].items() if data["missing"]})
    if args.previews:
        subprocess.run([sys.executable, "-B", str(ROOT / "scripts" / "prepare_previews.py")], check=True)


if __name__ == "__main__":
    main()
