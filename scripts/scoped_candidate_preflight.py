#!/usr/bin/env python3
"""Independent, bounded tar preflight. Run from trusted source before extraction."""
import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import stat
import tarfile
import tempfile
from contextlib import contextmanager, nullcontext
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

@contextmanager
def authenticated_snapshot(path, expected_sha, commit):
    """Snapshot exact compressed bytes into a private, unlinked file before parsing."""
    require(HEX.fullmatch(expected_sha) and COMMIT.fullmatch(commit), "Expected digest and commit required")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source, tempfile.TemporaryFile(mode="w+b") as snapshot:
        st = os.fstat(source.fileno())
        require(stat.S_ISREG(st.st_mode) and 0 < st.st_size <= 160 * MIB, "Invalid archive file or compressed size")
        h, size = hashlib.sha256(), 0
        while chunk := source.read(MIB):
            size += len(chunk)
            require(size <= 160 * MIB, "Compressed archive limit exceeded")
            h.update(chunk)
            snapshot.write(chunk)
        require(size == st.st_size and h.hexdigest() == expected_sha, "Archive SHA-256 mismatch")
        snapshot.seek(0)
        yield snapshot

RELEASE_FILES = frozenset({
    *(name for name in FILES if not name.startswith((R + "tests/", "scripts/", "docs/", T))),
    *(T + name for name in ("package-lock.json", "typed-lock-inventory.json", "typed-runtime-notices.txt",
                            "typed-commit.txt", "typed-build.sha256", "dist/typed-views.js", "dist/typed-views.css")),
    "deploy/scoped/export-rehearsal.cjs", "deploy/scoped/check-health.cjs",
    "licenses/rust-inventory.json", "licenses/rust-notices.txt",
})


# Deliberate deployed-file allowlist; review archives retain build provenance off-host.
RUNTIME_FILES = frozenset({
    BIN, "LICENSE", "licenses/DarsChin-MIT.txt", "licenses/rust-notices.txt",
    "assets/fonts/estedad/OFL.txt", "assets/fonts/estedad/Estedad-variable.woff2",
    *( "assets/branding/" + n for n in ("vahedchi-icon.svg", "aidarc.webp", "azad-university.webp",
       "science-research-branch.webp", "takin.webp", "takinpro.webp", "takintech.webp")),
    *(R + "browser/" + n for n in ("client.js", "ui.js", "index.html", "style.css")),
    *(T + n for n in ("dist/typed-views.js", "dist/typed-views.css", "typed-runtime-notices.txt")),
    *( "src/" + n for n in ("scoped-export-http.cjs", "scoped-student-png.cjs", "scoped-export-bridge.js",
       "scoped-print-workbook.js", "education-report.js", "export-files.js")),
    "deploy/scoped/export-rehearsal.cjs", "deploy/scoped/check-health.cjs",
})
RUNTIME_MANIFEST = "runtime-manifest.json"


DRAFT_NOTICE = "licenses/rust-notices-draft.txt"
REHEARSAL_FILES = (RELEASE_FILES - {"licenses/rust-notices.txt"}) | {DRAFT_NOTICE}


def layout(release, rehearsal=False):
    require(not rehearsal or release, "Rehearsal requires optimized profile")
    files = REHEARSAL_FILES if rehearsal else RELEASE_FILES if release else FILES
    members = {ROOT + "/" + name for name in files | {MANIFEST}}
    directories = {str(d) for name in members for d in PurePosixPath(name).parents if str(d) != "."}
    return files, members, directories


def inspect_snapshot(raw, commit, destination=None, *, release=False, rehearsal=False, runtime_sha=None):
    """Validate headers and bytes; rehearsal archives can never be staged."""
    require(not rehearsal or destination is None, "Rehearsal cannot be staged")
    require(runtime_sha is None or (release and not rehearsal and destination is not None and HEX.fullmatch(runtime_sha)),
            "Runtime projection requires authenticated reviewed release staging")
    allowed, members, parents = layout(release, rehearsal)
    found, directories, captured = {}, set(), {}
    total = 0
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
                require(name in parents and info.size == 0 and info.mode in (0o700, 0o755), "Unexpected directory")
                directories.add(name)
                continue
            require(info.isfile() and name in members, "Unexpected archive member")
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
            target = destination / name if destination is not None and (runtime_sha is None or rel in RUNTIME_FILES) else None
            # All parent directories were created privately from the trusted allowlist.
            out = os.fdopen(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") if target is not None else nullcontext()
            with out as sink:
                while remaining:
                    chunk = read_exact(stream, min(MIB, remaining))
                    if first and rel == BIN:
                        require(chunk.startswith(b"\x7fELF"), "Invalid executable header")
                        if release:
                            require(chunk[4:6] == b"\x02\x01" and chunk[18:20] == b"\x3e\x00",
                                    "Expected a little-endian 64-bit x86 executable")
                    first = False
                    h.update(chunk)
                    if buf is not None:
                        buf.extend(chunk)
                    if sink is not None:
                        sink.write(chunk)
                    remaining -= len(chunk)
            require(not any(read_exact(stream, (-info.size) % 512)), "Nonzero tar member padding")
            found[name] = {"path": rel, "bytes": info.size, "sha256": h.hexdigest(), "mode": info.mode}
            if buf is not None:
                captured[rel] = bytes(buf)
    require(set(found) == members and directories == parents, "Missing or unexpected archive members")
    m = json.loads(captured[MANIFEST], object_pairs_hook=no_duplicates)
    require(type(m) is dict and set(m) == {"schema", "syntheticOnly", "publicationAllowed", "build",
        "testedCommit", "platform", "node", "playwright", "files"}, "Invalid manifest fields")
    schema = ("vahedchi-scoped-release-rehearsal-v1" if rehearsal else
              "vahedchi-scoped-release-v1" if release else "vahedchi-scoped-candidate-v2")
    require(m["schema"] == schema and m["syntheticOnly"] is True
        and m["publicationAllowed"] is False and m["build"] == ("release" if release else "debug") and m["testedCommit"] == commit
        and m["platform"] == "linux-x64" and m["node"] == "26.15.0" and m["playwright"] == "1.66.0",
        "Manifest boundary or exact commit mismatch")
    expected = [found[ROOT + "/" + p] for p in sorted(allowed)]
    require(type(m["files"]) is list and all(type(x) is dict and type(x.get("bytes")) is int
        and type(x.get("mode")) is int for x in m["files"]) and m["files"] == expected, "Manifest file mismatch")
    require(captured[T + "typed-commit.txt"] == (commit + "\n").encode(), "Typed commit mismatch")
    if destination is not None:
        # Never grant executable permission before the complete archive has passed.
        for name, entry in found.items():
            if runtime_sha is not None and entry["path"] not in RUNTIME_FILES:
                continue
            target = destination / name
            if release:
                with target.open("rb") as file:
                    os.fchmod(file.fileno(), entry["mode"] & 0o500)
                    os.fsync(file.fileno())
            else:
                target.chmod(entry["mode"])
    if runtime_sha is not None:
        require(RUNTIME_FILES <= allowed, "Runtime allowlist exceeds reviewed archive")
        receipt = {"schema": "vahedchi-runtime-projection-v1", "testedCommit": commit,
                   "reviewArchiveSha256": runtime_sha, "syntheticOnly": True,
                   "publicationAllowed": False, "platform": m["platform"],
                   "node": m["node"], "playwright": m["playwright"],
                   "files": [entry for entry in expected if entry["path"] in RUNTIME_FILES]}
        target = destination / ROOT / RUNTIME_MANIFEST
        with os.fdopen(os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o400), "wb") as stream:
            stream.write(json.dumps(receipt, sort_keys=True, separators=(",", ":")).encode() + b"\n")
            stream.flush()
            os.fsync(stream.fileno())
        return len(RUNTIME_FILES)
    return len(expected)

def verify(path, expected_sha, commit):
    with authenticated_snapshot(path, expected_sha, commit) as raw:
        return inspect_snapshot(raw, commit)

def stage(path, expected_sha, commit, destination, *, release=False, runtime_only=False):
    """Create one new private rehearsal tree. No overwrite, activation or execution."""
    require(not runtime_only or release, "Runtime projection requires a reviewed release profile")
    destination = Path(destination)
    require(destination.is_absolute() and destination == destination.resolve(), "Canonical absolute destination required")
    parent = destination.parent
    st = parent.stat()
    require(stat.S_ISDIR(st.st_mode) and st.st_uid == os.geteuid() and not (st.st_mode & 0o022),
            "Destination parent must be owned and not group/world writable")
    with authenticated_snapshot(path, expected_sha, commit) as raw:
        # Exclusive mkdir: pre-existing directories/symlinks are never cleaned or overwritten.
        destination.mkdir(mode=0o700)
        try:
            directories = ({str(d) for n in RUNTIME_FILES | {RUNTIME_MANIFEST}
                            for d in PurePosixPath(ROOT + "/" + n).parents if str(d) != "."}
                           if runtime_only else layout(release)[2])
            for name in sorted(directories, key=lambda x: (x.count("/"), x)):
                (destination / name).mkdir(mode=0o700)
            count = inspect_snapshot(raw, commit, destination, release=release,
                                     runtime_sha=expected_sha if runtime_only else None)
            if release:
                directories = sorted(directories, key=lambda name: -name.count("/"))
                for directory in [*(destination / name for name in directories), destination, parent]:
                    fd = os.open(directory, os.O_DIRECTORY | os.O_NOFOLLOW)
                    try:
                        if directory != parent:
                            os.fchmod(fd, 0o500)
                        os.fsync(fd)
                    finally:
                        os.close(fd)
            return count
        except BaseException:
            if release:
                for root, _, _ in os.walk(destination):
                    os.chmod(root, 0o700)
            shutil.rmtree(destination)
            raise

def verify_runtime_tree(root, commit, archive_sha, receipt_sha):
    """Check a private transferred tree against a separately trusted receipt digest.
    No activation. Caller must keep this tree under exclusive operator control.
    """
    root = Path(root)
    require(COMMIT.fullmatch(commit) and HEX.fullmatch(archive_sha) and HEX.fullmatch(receipt_sha),
            "Trusted runtime identities required")
    require(root.is_absolute() and root == root.resolve(), "Canonical runtime root required")
    allowed = RUNTIME_FILES | {RUNTIME_MANIFEST}
    dirs = {str(d) for n in allowed for d in PurePosixPath(n).parents if str(d) != "."}
    found, found_dirs = set(), set()
    def check_dir(path):
        st = path.lstat()
        require(stat.S_ISDIR(st.st_mode) and st.st_uid == os.geteuid()
                and stat.S_IMODE(st.st_mode) == 0o500, "Invalid runtime directory")
        for entry in path.iterdir():
            rel = entry.relative_to(root).as_posix()
            st = entry.lstat()
            if stat.S_ISDIR(st.st_mode):
                require(rel in dirs, "Unexpected runtime directory")
                found_dirs.add(rel)
                check_dir(entry)
            else:
                require(rel in allowed and stat.S_ISREG(st.st_mode) and st.st_nlink == 1
                        and st.st_uid == os.geteuid() and stat.S_IMODE(st.st_mode) == (0o500 if rel == BIN else 0o400),
                        "Unexpected runtime file, link or mode")
                found.add(rel)
    check_dir(root)
    require(found == allowed and found_dirs == dirs, "Incomplete runtime tree")
    def read_digest(rel, limit, capture=False):
        with os.fdopen(os.open(root / rel, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
            st = os.fstat(stream.fileno())
            require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and 0 < st.st_size <= limit,
                    "Invalid runtime file size")
            h, size, buf = hashlib.sha256(), 0, bytearray()
            while chunk := stream.read(MIB):
                size += len(chunk)
                require(size <= limit, "Runtime file limit exceeded")
                h.update(chunk)
                if capture:
                    buf.extend(chunk)
            require(size == st.st_size, "Runtime file changed")
            return h.hexdigest(), size, bytes(buf)
    checksum, _, raw = read_digest(RUNTIME_MANIFEST, 128 * 1024, True)
    require(checksum == receipt_sha, "Runtime receipt checksum mismatch")
    receipt = json.loads(raw, object_pairs_hook=no_duplicates)
    require(type(receipt) is dict and set(receipt) == {"schema", "testedCommit", "reviewArchiveSha256",
        "syntheticOnly", "publicationAllowed", "platform", "node", "playwright", "files"},
        "Invalid runtime receipt")
    require(receipt["schema"] == "vahedchi-runtime-projection-v1" and receipt["testedCommit"] == commit
            and receipt["reviewArchiveSha256"] == archive_sha and receipt["syntheticOnly"] is True
            and receipt["publicationAllowed"] is False and receipt["platform"] == "linux-x64"
            and receipt["node"] == "26.15.0" and receipt["playwright"] == "1.66.0",
            "Runtime receipt identity mismatch")
    entries = receipt["files"]
    require(type(entries) is list and len(entries) == len(RUNTIME_FILES), "Invalid runtime file inventory")
    for rel, entry in zip(sorted(RUNTIME_FILES), entries):
        require(type(entry) is dict and set(entry) == {"path", "bytes", "sha256", "mode"}
                and entry["path"] == rel and type(entry["bytes"]) is int
                and type(entry["mode"]) is int and entry["mode"] == (0o755 if rel == BIN else 0o644),
                "Invalid runtime inventory entry")
        digest, size, _ = read_digest(rel, 512 * MIB if rel == BIN else 8 * MIB)
        require(digest == entry["sha256"] and size == entry["bytes"], "Runtime payload mismatch")
    return len(RUNTIME_FILES)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--sha256", required=True, help="Trusted archive SHA-256")
    parser.add_argument("--commit", required=True, help="Trusted exact tested commit")
    parser.add_argument("--stage", type=Path, help="Exclusive new private rehearsal destination; no execution")
    a = parser.parse_args()
    try:
        n = stage(a.archive, a.sha256, a.commit, a.stage) if a.stage is not None else verify(a.archive, a.sha256, a.commit)
    except (ValueError, OSError, EOFError, tarfile.TarError, UnicodeError) as e:
        parser.exit(1, "Candidate preflight refused: " + str(e) + "\n")
    print(f"Verified synthetic candidate: {a.commit}, {n} exact files; " +
          ("staged privately, no execution." if a.stage is not None else "no extraction."))

if __name__ == "__main__":
    main()
