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


GIT_BLOB = re.compile(r"[0-9a-f]{40}")
SHA256 = re.compile(r"[0-9a-f]{64}")
REPO_NAME = re.compile(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")
CANDIDATES = SOURCE / "docs" / "third-party-notice-candidates"


def git_blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data,
                        usedforsecurity=False).hexdigest()


def read_confined(root, relative):
    require(isinstance(relative, str) and SAFE_PATH.fullmatch(relative), "Invalid candidate path")
    path = Path(relative)
    require(not path.is_absolute() and ".." not in path.parts and path.parts, "Invalid candidate path")
    full = root / path
    require(full.resolve(strict=True) == full, "Unexpected candidate symlink")
    return bounded(full, 512 * 1024)


def load_fallbacks(root):
    data = json.loads(read_confined(root, "manifest.json"), object_pairs_hook=no_duplicates)
    require(data["schemaVersion"] == 1 and len(data["packages"]) <= 64, "Invalid candidate inventory")
    entries = {}
    for entry in data["packages"]:
        key = entry["name"], entry["version"]
        require(key not in entries and SHA256.fullmatch(entry["checksum"]) and
                REPO_NAME.fullmatch(entry["repository"]) and GIT_BLOB.fullmatch(entry["commit"]),
                "Invalid candidate provenance")
        entries[key] = entry
    return entries


def fallback_candidates(package, lock_entry, entry, root):
    require(entry["name"] == lock_entry["name"] and entry["version"] == lock_entry["version"] and
            entry["checksum"] == lock_entry.get("checksum"), "Candidate lock checksum mismatch")
    mode = entry["mode"]
    if mode == "cargo-vcs":
        vcs = json.loads(read_confined(package, ".cargo_vcs_info.json"), object_pairs_hook=no_duplicates)
        require(vcs["git"]["sha1"] == entry["commit"] and
                vcs["path_in_vcs"] == entry["packagePath"] and not vcs["git"].get("dirty", False),
                "Cargo VCS provenance mismatch")
    elif mode == "legacy-source-match":
        require(not (package / ".cargo_vcs_info.json").exists(), "Legacy VCS metadata unexpectedly present")
        matches = entry["sourceMatches"]
        require(len(matches) == 2 and {f["path"] for f in matches} == {"build.rs", "src/lib.rs"},
                "Invalid legacy source evidence")
        for f in matches:
            require(GIT_BLOB.fullmatch(f["blob"]), "Invalid legacy source blob")
            actual = git_blob(read_confined(package, f["path"]))
            require(actual == f["blob"],
                    f"Legacy source evidence mismatch: {entry['name']}-{entry['version']} "
                    f"{f['path']}: expected {f['blob']}, observed {actual}")
    else:
        raise ValueError("Unsupported candidate provenance mode")
    require(0 < len(entry["files"]) <= 8, "Invalid fallback notice count")
    result = []
    seen = set()
    for f in entry["files"]:
        path, blob, kind = f["path"], f["blob"], f["kind"]
        require(GIT_BLOB.fullmatch(blob) and SAFE_PATH.fullmatch(path) and
                not Path(path).is_absolute() and ".." not in Path(path).parts and path not in seen,
                "Invalid fallback notice identity")
        seen.add(path)
        require(kind in {"package", "upstream"}, "Invalid fallback notice kind")
        data = read_confined(package, path) if kind == "package" else read_confined(root, blob + ".txt")
        require(git_blob(data) == blob, "Pinned notice bytes mismatch")
        result.append((path, data, {"kind": kind, "repository": entry["repository"],
                                   "commit": entry["commit"], "blob": blob, "mode": mode}))
    return result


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


def collect(metadata, registry, lock, coverage=None, fallbacks=None, candidate_root=None):
    locked = {(p["name"], p["version"], p.get("source")): p for p in lock["package"]}
    expected = set(locked)
    fallbacks = fallbacks or {}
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
        candidates = [(file.relative_to(package).as_posix(), bounded(file, 512 * 1024), None)
                      for file in files]
        fallback = fallbacks.get((p["name"], p["version"]))
        if not candidates and fallback is not None:
            candidates = fallback_candidates(package, locked[key], fallback, candidate_root)
        if not candidates:
            missing.append(label)
        record = {"name": p["name"], "version": p["version"], "license": p.get("license"),
                  "status": "candidates-found" if candidates else "manual-collection-required", "files": []}
        for rel, data, provenance in candidates:
            content = data.decode("utf8")
            require(content.strip() and "\0" not in content, "Invalid notice")
            item = {"path": rel, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
            if provenance:
                item["provenance"] = provenance
            record["files"].append(item)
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
                                   args.registry, tomllib.load(file), coverage,
                                   load_fallbacks(CANDIDATES), CANDIDATES)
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
