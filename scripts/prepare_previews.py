#!/usr/bin/env python3
"""Resolve arcade art into a local cache and a source-level launcher catalog."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import struct
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

from prepare_packs import CONFIG, ROOT, atomic_file, confined, driver_catalog, json_write

CACHE = ROOT / "work" / "previews"
FORMATS = {"Named_Snaps": "snap", "Named_Titles": "title", "Named_Boxarts": "box"}
LIMIT = 16 * 1024 * 1024
PNG = b"\x89PNG\r\n\x1a\n"


@dataclass(frozen=True)
class Art:
    repository: str
    revision: str
    path: str
    digest: str
    size: int
    symbolic: bool

    @property
    def url(self):
        return f"https://raw.githubusercontent.com/{self.repository}/{self.revision}/{urllib.parse.quote(self.path)}"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def fetch(url, limit):
    request = urllib.request.Request(url, headers={"User-Agent": "Arcade-local-previews"})
    with urllib.request.urlopen(request, timeout=16) as response:
        payload = response.read(limit + 1)
    if len(payload) > limit:
        raise ValueError(f"Preview download exceeds the byte limit: {url}")
    return payload


def normalized(title):
    decomposed = unicodedata.normalize("NFKD", title.casefold())
    return "".join(char for char in decomposed if char.isascii() and char.isalnum())


def base_names(title):
    title = re.sub(r"\s*\([^()]*\)(?:\s*\([^()]*\))*\s*$", "", title)
    return {normalized(title), *(normalized(part) for part in re.split(r"\s+[/_]\s+", title))} - {""}


def provider_index(provider, offline):
    key, repository, revision = (provider[field] for field in ("id", "repository", "revision"))
    if not re.fullmatch(r"[a-z0-9-]+", key) or not re.fullmatch(r"[\w.-]+/[\w.-]+", repository):
        raise ValueError(f"Invalid thumbnail provider: {key}")
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError(f"Provider {key} requires a pinned Git tree")
    target = ROOT / "work" / f"{key}-preview-index.json"
    index = read(target) if target.is_file() else {}
    if index.get("sha") != revision or index.get("truncated"):
        if offline:
            return []
        index = json.loads(fetch(f"https://api.github.com/repos/{repository}/git/trees/{revision}?recursive=1", LIMIT))
        if index.get("sha") != revision or index.get("truncated"):
            raise ValueError(f"Missing or incomplete thumbnail tree: {key}")
        json_write(target, index)
    return [Art(repository, revision, row["path"], row["sha"], row["size"], row["mode"] == "120000")
            for row in index["tree"] if row["type"] == "blob" and row["path"].split("/")[0] in FORMATS
            and len(PurePosixPath(row["path"]).parts) == 2 and row["path"].endswith(".png")
            and re.fullmatch(r"[a-f0-9]{40}", row["sha"]) and 0 < row["size"] <= LIMIT]


def image_shape(payload):
    if len(payload) < 33 or not payload.startswith(PNG) or payload[12:16] != b"IHDR":
        raise ValueError("Invalid preview PNG")
    width, height = struct.unpack_from(">II", payload, 16)
    if not 1 <= width <= 8192 or not 1 <= height <= 8192:
        raise ValueError("Invalid preview dimensions")
    return {"width": width, "height": height}


def save_preview(payload, kind, origin):
    shape = image_shape(payload)
    digest = hashlib.sha256(payload).hexdigest()
    name = f"{digest}.png"
    path = CACHE / name
    if not path.is_file() or path.read_bytes() != payload:
        with atomic_file(path, "w+b") as output:
            output.write(payload)
    return {"path": path.relative_to(ROOT).as_posix(), "kind": kind, "origin": origin, **shape}


def git_blob(art, offline):
    path = CACHE / "blobs" / art.digest
    payload = path.read_bytes() if path.is_file() else b""
    def valid(data):
        return len(data) == art.size and hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest() == art.digest
    if not valid(payload):
        if offline:
            return None
        payload = fetch(art.url, art.size)
        if not valid(payload):
            raise ValueError("Thumbnail blob hash mismatch")
        with atomic_file(path, "w+b") as output:
            output.write(payload)
    return payload


def produce(art, index, offline):
    original = art
    seen = set()
    while art and art.path not in seen:
        seen.add(art.path)
        payload = git_blob(art, offline)
        if payload is None:
            return None
        if not art.symbolic:
            return save_preview(payload, FORMATS[original.path.split("/")[0]], original.url)
        path = posixpath.normpath(posixpath.join(posixpath.dirname(art.path), payload.decode().strip()))
        art = index.get((art.repository, path))
    return None


def catalog_drivers():
    catalog = defaultdict(list)
    by_name = defaultdict(set)
    prepare = read(CONFIG / "prepare.json")
    for profile in prepare["profiles"]:
        path = profile.get("dat") or profile.get("driverSource") or profile["driverSources"][0]["path"]
        drivers, _ = driver_catalog(confined(path, "vendor"), profile)
        for driver in drivers:
            catalog[driver.id].append(driver)
            for name in base_names(driver.title):
                by_name[name].add(driver.parent or driver.id)
    return catalog, by_name


def selected_driver(source, packs, partial, rules, drivers, by_name):
    if packs:
        return packs[0]["driver"]
    if source in rules:
        return rules[source]
    stem = Path(source).stem
    if stem in drivers:
        return stem
    identities = by_name.get(normalized(stem), set())
    if len(identities) == 1:
        return next(iter(identities))
    return partial.get(source, "")


def art_candidates(driver, drivers, exact, bases):
    variants = drivers.get(driver, ())
    titles = {normalized(row.title) for row in variants}
    exact_hits = {item for title in titles for item in exact.get(title, ())}
    related = set()
    for row in variants:
        parents = [row, *drivers.get(row.parent, ())]
        for parent in parents:
            for title in base_names(parent.title):
                related.update(bases.get(title, ()))
    # Exact database labels beat parent art. Prefer gameplay to text-heavy title screens.
    result = []
    for group in (exact_hits, related - exact_hits):
        for kind in FORMATS:
            matches = sorted((item for item in group if item.path.startswith(kind + "/")),
                             key=lambda item: (item.symbolic, item.repository, len(item.path), item.path))
            result.extend(matches[:3])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Use cached art and local proof captures only")
    parser.add_argument("--dry-run", action="store_true", help="Print unresolved names without fetching images")
    args = parser.parse_args()
    settings = read(CONFIG / "previews.json")
    if settings.get("schemaVersion") != 1:
        parser.error("Unsupported preview configuration version")
    path = CONFIG / "packs.json"
    manifest = read(path)
    compatibility = read(ROOT / "research" / "compatibility.json")
    audit = read(ROOT / "research" / "boot-audit.json") if (ROOT / "research" / "boot-audit.json").is_file() else {"archives": []}
    ready = {None, *(item["id"] for item in manifest["dependencies"] if item["status"] == "ready")}
    passed = {item["id"]: item["packSha256"] for row in audit["archives"] for item in row["attempts"] if item["status"] == "booted"}
    captures = {item["id"]: item["preview"] for row in audit["archives"] for item in row["attempts"]
                if item["status"] == "booted" and "preview" in item}
    packs_by_source = defaultdict(list)
    for pack in manifest["packs"]:
        packs_by_source[pack["source"]].append(pack)
    for packs in packs_by_source.values():
        packs.sort(key=lambda pack: (passed.get(pack["id"]) != pack["sha256"], pack["dependency"] not in ready))
    partial = {}
    for profile in compatibility["profiles"].values():
        for row in profile["archives"]:
            candidates = row.get("candidates", [])
            if candidates and candidates[0]["localChips"] >= 3:
                partial.setdefault(row["source"], candidates[0]["driver"])
    sources = sorted({row["source"] for row in compatibility["sources"]} | packs_by_source.keys())
    wanted = settings.get("wanted", {})
    installed = set(sources)
    sources = sorted(installed | wanted.keys())
    drivers, by_name = catalog_drivers()
    if any(driver not in drivers for driver in settings["aliases"].values()):
        parser.error("A source alias references a driver outside the configured DATs")
    image_index = {}
    exact, bases = defaultdict(list), defaultdict(list)
    for provider in settings["providers"]:
        try:
            records = provider_index(provider, args.offline)
        except urllib.error.URLError as error:
            print(f"{provider['id']} index unavailable: {error.reason}")
            continue
        for item in records:
            image_index[item.repository, item.path] = item
            name = PurePosixPath(item.path).stem
            exact[normalized(name)].append(item)
            for base in base_names(name):
                bases[base].append(item)
    if (CACHE / "blobs").resolve() != CACHE / "blobs":
        parser.error("The preview cache and blob directory must be local workspace paths")
    if not image_index and not args.offline:
        parser.error("No pinned thumbnail index is available")
    if not args.dry_run:
        (CACHE / "blobs").mkdir(parents=True, exist_ok=True)

    def resolve(source):
        if PurePosixPath(source).name != source or "\\" in source or not source.lower().endswith(".zip"):
            raise ValueError(f"Invalid cartridge source name: {source}")
        packs = packs_by_source.get(source, [])
        identity = selected_driver(source, packs, partial, settings["aliases"], drivers, by_name) or wanted.get(source, "")
        preview_driver = settings["aliases"].get(source, identity)
        candidate = next(iter(drivers.get(identity, [])), None)
        result = {"source": source, "title": packs[0]["title"] if packs else candidate.title if candidate else Path(source).stem,
                  "driver": identity, "year": packs[0]["year"] if packs else candidate.year if candidate else ""}
        if source not in installed:
            result["inputNeeded"] = True
        art = art_candidates(preview_driver, drivers, exact, bases)
        if args.dry_run:
            if not art:
                print(f"{source:35} {identity:16} {result['title']}")
            return result
        errors = []
        for image in art:
            try:
                entry = produce(image, image_index, args.offline)
                if entry:
                    result["preview"] = entry
                    return result
            except (OSError, ValueError) as error:
                errors.append(str(error))
        proof = confined(f"work/proofs/{Path(source).stem}/gameplay.png", "work")
        if proof.is_file() and any(passed.get(pack["id"]) == pack["sha256"] for pack in packs):
            result["preview"] = save_preview(proof.read_bytes(), "capture", proof.relative_to(ROOT).as_posix())
            return result
        for pack in packs:
            capture = captures.get(pack["id"])
            if not capture or passed.get(pack["id"]) != pack["sha256"]:
                continue
            preview = confined(f"work/browser/previews/{pack['id']}.png", "work")
            if preview.is_file():
                payload = preview.read_bytes()
                if hashlib.sha256(payload).hexdigest() == capture["sha256"]:
                    result["preview"] = save_preview(payload, "capture", preview.relative_to(ROOT).as_posix())
                    return result
        if errors:
            print(f"{source}: {errors[0]}")
        return result

    with ThreadPoolExecutor(max_workers=8) as pool:
        catalog = list(pool.map(resolve, sources))
    if args.dry_run:
        return
    manifest["catalog"] = catalog
    json_write(path, manifest)
    pictured = {row["source"] for row in catalog if "preview" in row}
    runnable = {pack["source"] for pack in manifest["packs"]
                if passed.get(pack["id"]) == pack["sha256"] or (not passed and pack["dependency"] in ready)}
    counts = Counter(row.get("preview", {}).get("kind", "placeholder") for row in catalog)
    print(f"Preview coverage: {len(runnable & pictured)}/{len(runnable)} runnable, {len(pictured)}/{len(catalog)} total")
    print(dict(sorted(counts.items())))


if __name__ == "__main__":
    main()
