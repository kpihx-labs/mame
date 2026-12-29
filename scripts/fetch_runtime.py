#!/usr/bin/env python3
"""Cache pinned EmulatorJS assets, DAT metadata and optional audit tooling."""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import shutil
import tarfile
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
CACHE_ROOTS = (ROOT / "vendor", ROOT / "work")


def download(record):
    path = (ROOT / record["path"]).resolve()
    url = urllib.parse.urlsplit(record["url"])
    if (not any(path.is_relative_to(folder) for folder in CACHE_ROOTS)
            or url.scheme != "https" or not url.netloc
            or not re.fullmatch(r"[a-f0-9]{64}", record["sha256"])
            or not isinstance(record["bytes"], int) or not record["bytes"] > 0):
        raise ValueError(f"Invalid locked download: {record['path']}")
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.stat().st_size == record["bytes"]:
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() == record["sha256"]:
                return path, "cached"
    temporary = path.with_suffix(path.suffix + ".next")
    checksum = hashlib.sha256()
    size = 0
    try:
        request = urllib.request.Request(record["url"], headers={"User-Agent": "Arcade-local-cache"})
        with urllib.request.urlopen(request, timeout=60) as response, temporary.open("wb") as stream:
            if urllib.parse.urlsplit(response.url).scheme != "https":
                raise ValueError("Insecure download redirect")
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > record["bytes"]:
                    raise ValueError("Download exceeds locked byte count")
                checksum.update(chunk)
                stream.write(chunk)
        if size != record["bytes"] or checksum.hexdigest() != record["sha256"]:
            raise ValueError(f"Byte count or SHA-256 mismatch: {record['path']}")
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return path, "downloaded"


def audit_package(package):
    source = (ROOT / package["archive"]).resolve()
    name = package["id"]
    if not source.is_relative_to(ROOT / "work") or not re.fullmatch(r"[a-z0-9-]+", name):
        raise ValueError("Invalid audit package")
    target = ROOT / "work" / "node_modules" / name
    installed = target / "package.json"
    if installed.is_file() and json.loads(installed.read_text()).get("version") == package["version"]:
        return
    staging = target.with_name(name + ".next")
    if target.exists() or staging.exists():
        raise ValueError(f"Remove or move the outdated cache before re-installing {target.relative_to(ROOT)}")
    staging.mkdir(parents=True)
    try:
        with tarfile.open(source) as archive:
            for member in archive:
                if not member.name.startswith("package/") or not member.isfile():
                    continue
                path = (staging / member.name.removeprefix("package/")).resolve()
                if not path.is_relative_to(staging):
                    raise ValueError("Package path escapes staging")
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(member) as content, path.open("wb") as output:
                    shutil.copyfileobj(content, output)
        staging.replace(target)
    except BaseException:
        shutil.rmtree(staging)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit", action="store_true", help="Also vendor the pinned Playwright Node library")
    args = parser.parse_args()
    lock = json.loads((ROOT / "config" / "fetch.json").read_text())
    if lock["schemaVersion"] != 1:
        parser.error("Unsupported cache lock schema")
    records = [record for record in lock["files"] if args.audit or not record.get("auditOnly")]
    if len({record["path"] for record in records}) != len(records):
        parser.error("Duplicate cache lock paths")
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for path, state in pool.map(download, records):
            print(f"{state}: {path.relative_to(ROOT)}")
    if args.audit:
        audit_package(lock["auditPackage"])


if __name__ == "__main__":
    main()
