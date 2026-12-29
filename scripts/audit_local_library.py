#!/usr/bin/env python3
"""Compare staged local game archives with the project inventory by SHA-256."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import zipfile
import zlib

from prepare_packs import CONFIG, confined, json_write, sha256


def archives(root):
    return sorted(path for path in root.rglob("*")
                  if path.suffix.lower() == ".zip" and path.is_file()
                  and path.resolve().is_relative_to(root))


def compare(source, library, output):
    local = defaultdict(list)
    with ThreadPoolExecutor(max_workers=4) as executor:
        files = archives(library)
        for path, digest in zip(files, executor.map(sha256, files)):
            local[digest].append(path.relative_to(library).as_posix())

        def inspect(path):
            digest = sha256(path)
            row = {
                "archive": path.relative_to(source).as_posix(),
                "bytes": path.stat().st_size,
                "sha256": digest,
                "identicalLocalArchives": local.get(digest, []),
            }
            try:
                with zipfile.ZipFile(path) as archive:
                    row["members"] = sum(not member.is_dir() for member in archive.infolist())
                    damaged = archive.testzip()
                    row["integrity"] = "member-error" if damaged else "valid"
                    if damaged:
                        row["firstBrokenMember"] = damaged
            except (OSError, EOFError, ValueError, RuntimeError, NotImplementedError, zipfile.BadZipFile, zlib.error) as error:
                row["integrity"] = "unreadable"
                row["error"] = str(error)
            return row

        rows = list(executor.map(inspect, archives(source)))

    output.parent.mkdir(parents=True, exist_ok=True)
    json_write(output, rows)
    duplicates = sum(bool(row["identicalLocalArchives"]) for row in rows)
    print(f"{len(rows)} staged ZIPs, {duplicates} identical to local content, {len(rows) - duplicates} new byte signatures")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Local staging directory containing ZIPs")
    parser.add_argument("--output", default="work/mounted-library/inventory.json")
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    if not source.is_dir():
        parser.error("Source must be a directory")
    settings = json.loads((CONFIG / "prepare.json").read_text())
    compare(source, confined(settings["source"], "assets"), confined(args.output, "work"))


if __name__ == "__main__":
    main()
