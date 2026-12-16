#!/usr/bin/env python3
"""Independent, bounded tar preflight. Run from trusted source before extraction."""
import argparse
import gzip
import hashlib
import json
import re
import stat
import tarfile
from pathlib import Path, PurePosixPath

ROOT = "vahedchi-scoped-candidate"
R = "research/laravel-rust-storage/"
T = R + "typed-ui/"
BIN = "bin/vahedchi-laravel-storage-research"
MANIFEST = "candidate-manifest.json"
MIB = 1024 * 1024
HEX = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")
FILES = frozenset([
    "LICENSE", "licenses/DarsChin-MIT.txt", "assets/fonts/estedad/OFL.txt",
    "assets/fonts/estedad/Estedad-variable.woff2",
    "scripts/scoped-candidate-artifact.cjs", "docs/SCOPED_CANDIDATE_REHEARSAL.md",
    R + "Cargo.lock", BIN,
    *("assets/branding/" + n for n in ("vahedchi-icon.svg", "aidarc.webp", "azad-university.webp",
       "science-research-branch.webp", "takin.webp", "takinpro.webp", "takintech.webp")),
    *(R + "browser/" + n for n in ("client.js", "ui.js", "index.html", "style.css")),
    *(R + "tests/" + n for n in ("scoped-browser-journey.cjs", "scoped-report-client.cjs",
       "scoped-rule-client.cjs", "scoped-report-workbook.cjs", "run-scoped-browser-candidate.cjs")),
    *(T + n for n in ("package.json", "package-lock.json", "tsconfig.json", "vite.config.mjs",
       "check-lock.cjs", "check-lock.test.cjs", "capture-build.cjs", "src/contracts.ts",
       "src/views.tsx", "src/theme.css", "dist/typed-views.js", "dist/typed-views.css",
       "typed-lock-inventory.json", "typed-runtime-notices.txt", "typed-commit.txt", "typed-build.sha256")),
    *("src/" + n for n in ("scoped-export-http.cjs", "scoped-student-png.cjs", "scoped-export-bridge.js",
       "scoped-print-workbook.js", "education-report.js", "export-files.js")),
])
FULL = {ROOT + "/" + p for p in FILES | {MANIFEST}}
DIRS = {str(d) for n in FULL for d in PurePosixPath(n).parents if str(d) != "."}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def read_exact(stream, n):
    b = stream.read(n)
    require(len(b) == n, "Truncated archive")
    return b

def no_duplicates(pairs):
    out = {}
    for key, value in pairs:
        require(key not in out, "Duplicate JSON key")
        out[key] = value
    return out

def verify(path, expected_sha, commit):
    require(HEX.fullmatch(expected_sha) and COMMIT.fullmatch(commit), "Expected digest and commit required")
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and 0 < st.st_size <= 160 * MIB, "Invalid archive file or compressed size")
    found, directories, captured = {}, set(), {}
    total = 0
    with path.open("rb") as raw:
        require(hashlib.file_digest(raw, "sha256").hexdigest() == expected_sha, "Archive SHA-256 mismatch")
        raw.seek(0)
        with gzip.GzipFile(fileobj=raw) as stream:
            while True:
                block = read_exact(stream, 512)
                if block == bytes(512):
                    require(read_exact(stream, 512) == bytes(512), "Invalid tar end")
                    tail = stream.read(65537)
                    require(len(tail) <= 65536 and not any(tail), "Unexpected tar trailing data")
                    break
                require(block[257:263] in (b"ustar\0", b"ustar "), "Only standard tar headers allowed")
                require(block[156:157] in (b"0", b"\0", b"5"), "Special tar entry refused")
                info = tarfile.TarInfo.frombuf(block, "utf-8", "strict")
                name = info.name
                require(not info.linkname and name not in found and name not in directories, "Link or duplicate entry")
                if info.isdir():
                    require(name in DIRS and info.size == 0 and info.mode in (0o700, 0o755), "Unexpected directory")
                    directories.add(name)
                    continue
                require(info.isfile() and name in FULL, "Unexpected archive member")
                rel = name[len(ROOT) + 1:]
                limit = 512 * MIB if rel == BIN else 128 * 1024 if rel == MANIFEST else 8 * MIB
                require(0 < info.size <= limit and info.mode == (0o755 if rel == BIN else 0o644), "Invalid member size or mode")
                total += info.size
                require(total <= 600 * MIB, "Uncompressed payload limit exceeded")
                h = hashlib.sha256()
                remaining = info.size
                first = True
                buf = bytearray() if rel in (MANIFEST, T + "typed-commit.txt") else None
                if rel == T + "typed-commit.txt":
                    require(info.size == 41, "Invalid typed commit length")
                while remaining:
                    chunk = read_exact(stream, min(MIB, remaining))
                    if first and rel == BIN:
                        require(chunk.startswith(b"\x7fELF"), "Invalid executable header")
                    first = False
                    h.update(chunk)
                    if buf is not None:
                        buf.extend(chunk)
                    remaining -= len(chunk)
                require(not any(read_exact(stream, (-info.size) % 512)), "Nonzero tar member padding")
                found[name] = {"path": rel, "bytes": info.size, "sha256": h.hexdigest(), "mode": info.mode}
                if buf is not None:
                    captured[rel] = bytes(buf)
    require(set(found) == FULL and directories == DIRS, "Missing or unexpected archive members")
    m = json.loads(captured[MANIFEST], object_pairs_hook=no_duplicates)
    require(type(m) is dict and set(m) == {"schema", "syntheticOnly", "publicationAllowed", "build",
        "testedCommit", "platform", "node", "playwright", "files"}, "Invalid manifest fields")
    require(m["schema"] == "vahedchi-scoped-candidate-v2" and m["syntheticOnly"] is True
        and m["publicationAllowed"] is False and m["build"] == "debug" and m["testedCommit"] == commit
        and m["platform"] == "linux-x64" and m["node"] == "26.15.0" and m["playwright"] == "1.66.0",
        "Manifest boundary or exact commit mismatch")
    expected = [found[ROOT + "/" + p] for p in sorted(FILES)]
    require(type(m["files"]) is list and all(type(x) is dict and type(x.get("bytes")) is int
        and type(x.get("mode")) is int for x in m["files"]) and m["files"] == expected, "Manifest file mismatch")
    require(captured[T + "typed-commit.txt"] == (commit + "\n").encode(), "Typed commit mismatch")
    return len(expected)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--sha256", required=True, help="Trusted archive SHA-256")
    parser.add_argument("--commit", required=True, help="Trusted exact tested commit")
    a = parser.parse_args()
    try:
        n = verify(a.archive, a.sha256, a.commit)
    except (ValueError, OSError, EOFError, tarfile.TarError, UnicodeError) as e:
        parser.exit(1, "Candidate preflight refused: " + str(e) + "\n")
    print(f"Pre-extraction synthetic candidate verified: {a.commit}, {n} exact files.")

if __name__ == "__main__":
    main()
