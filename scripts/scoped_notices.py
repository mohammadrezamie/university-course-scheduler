"""Collect third-party notice candidates from a separately trusted offline Cargo registry."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import tomllib

from scoped_release import SOURCE, R, bounded, require, no_duplicates

REGISTRY = "registry+https://github.com/rust-lang/crates.io-index"
NOTICE = re.compile(r"(?:LICEN[CS]E|COPYING|NOTICE|COPYRIGHT|UNLICENSE)(?:[-._][a-z0-9._-]+)?", re.I)
LEGAL_DIRS = {"license", "licenses", "licence", "licences", "legal", "notices", "copyright", "copying"}
DOC_DIRS = {"doc", "docs"}
TEXT_NAME = re.compile(r"[A-Za-z0-9_-]+(?:\.[0-9]+)*(?:\.(?:txt|md|rst))?", re.I)
SAFE_PATH = re.compile(r"[A-Za-z0-9._/-]+")


def notice_paths(package, declared):
    """Select bounded candidate files, not a license decision or arbitrary source scan."""
    selected = set()
    visited = 0

    def checked(path):
        require(path.is_relative_to(package) and path.resolve(strict=True) == path,
                "Unexpected notice link or path")
        require(SAFE_PATH.fullmatch(path.relative_to(package).as_posix()), "Unsafe notice name")

    def add(path):
        checked(path)
        require(path.is_file(), "Expected regular notice file")
        selected.add(path)
        require(len(selected) <= 64, "Too many candidate notices")

    def scan(directory, depth=0, legal=False):
        nonlocal visited
        checked(directory) if directory != package else None
        for path in directory.iterdir():
            visited += 1
            require(visited <= 4096, "Notice search exceeded bound")
            name = path.name.lower()
            candidate = NOTICE.fullmatch(path.name) or (legal and TEXT_NAME.fullmatch(path.name))
            descend = depth < 3 and (name in LEGAL_DIRS or (depth == 0 and name in DOC_DIRS) or legal)
            if path.is_symlink():
                require(not (candidate or descend), "Unexpected notice link")
                continue
            if path.is_dir() and descend:
                scan(path, depth + 1, legal or name in LEGAL_DIRS)
            elif candidate and path.is_file():
                add(path)

    scan(package)
    if declared is not None:
        require(isinstance(declared, str) and declared, "Invalid declared license file")
        path = Path(declared)
        require(".." not in path.parts, "Declared license file escapes package")
        if not path.is_absolute():
            path = package / path
        add(path)
    return sorted(selected)


def collect(metadata, registry, lock, coverage=None):
    expected = {(p["name"], p["version"], p.get("source")) for p in lock["package"]}
    chunks, missing = [], []
    require(registry.is_absolute() and registry.resolve(strict=True) == registry, "Registry root")
    for p in sorted(metadata["packages"], key=lambda item: (item["name"], item["version"])):
        key = p["name"], p["version"], p["source"]
        require(key in expected, "Unexpected package")
        expected.remove(key)
        if p["source"] is None:
            require(Path(p["manifest_path"]) == SOURCE / R / "Cargo.toml", "Unexpected local package")
            continue
        label = p["name"] + "-" + p["version"]
        package = registry / label
        require(p["source"] == REGISTRY and package.parent == registry and
                package.resolve(strict=True) == package and Path(p["manifest_path"]) == package / "Cargo.toml",
                "Unexpected registry path")
        files = notice_paths(package, p.get("license_file"))
        if not files:
            missing.append(label)
        record = {"name": p["name"], "version": p["version"], "license": p.get("license"),
                  "status": "candidates-found" if files else "manual-collection-required", "files": []}
        for file in files:
            data = bounded(file, 512 * 1024)
            content = data.decode("utf8")
            require(content.strip() and "\0" not in content, "Invalid notice")
            rel = file.relative_to(package).as_posix()
            record["files"].append({"path": rel, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
            chunks.append(f"--- {label} / {rel} ---\n{content}\n")
        if coverage is not None:
            coverage.append(record)
    require(not expected, "Incomplete Cargo metadata")
    return "".join(chunks), missing


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("registry", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--coverage", type=Path, help="Sanitized package-relative candidate inventory, not approval")
    args = parser.parse_args()
    coverage = []
    with (SOURCE / R / "Cargo.lock").open("rb") as file:
        notices, missing = collect(json.load(sys.stdin, object_pairs_hook=no_duplicates),
                                   args.registry, tomllib.load(file), coverage)
    with args.output.open("x", encoding="utf8") as file:
        file.write(notices)
    if args.coverage is not None:
        with args.coverage.open("x", encoding="utf8") as file:
            json.dump({"schemaVersion": 1, "scope": "candidate notice files only; independent license review required",
                       "registryPackages": len(coverage), "missingPackages": missing, "packages": coverage},
                      file, indent=2, sort_keys=True)
            file.write("\n")
    if missing:
        sys.exit("Manual notice collection required for " + ", ".join(missing))
