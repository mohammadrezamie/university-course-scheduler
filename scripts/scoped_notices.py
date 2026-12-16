"""Collect third-party notice candidates from a separately trusted offline Cargo registry."""
import argparse
import json
from pathlib import Path
import re
import sys
import tomllib

from scoped_release import SOURCE, R, bounded, require, no_duplicates

REGISTRY = "registry+https://github.com/rust-lang/crates.io-index"
NOTICE = re.compile(r"(?:LICEN[CS]E|COPYING|NOTICE|COPYRIGHT|UNLICENSE)(?:[-._][a-z0-9._-]+)?", re.I)


def collect(metadata, registry, lock):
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
        files = sorted(f for f in package.iterdir() if NOTICE.fullmatch(f.name) and f.is_file())
        if not files:
            missing.append(label)
        for file in files:
            require(not file.is_symlink(), "Unexpected notice link")
            text = bounded(file, 512 * 1024).decode("utf8")
            require(text.strip() and "\0" not in text, "Invalid notice")
            chunks.append(f"--- {label} / {file.name} ---\n{text}\n")
    require(not expected, "Incomplete Cargo metadata")
    return "".join(chunks), missing


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("registry", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with (SOURCE / R / "Cargo.lock").open("rb") as file:
        notices, missing = collect(json.load(sys.stdin, object_pairs_hook=no_duplicates),
                                   args.registry, tomllib.load(file))
    with args.output.open("x", encoding="utf8") as file:
        file.write(notices)
    if missing:
        sys.exit("Manual notice collection required for " + ", ".join(missing))
