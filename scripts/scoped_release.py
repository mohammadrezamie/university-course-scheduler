"""Offline release-profile assembly and guarded, private review staging. Never activates a service."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import stat
import subprocess
import tarfile
import tempfile
import tomllib

from scoped_candidate_preflight import (
    BIN, COMMIT, DRAFT_NOTICE, HEX, MANIFEST, MIB, R, ROOT, T, RUNTIME_RECEIPT,
    authenticated_snapshot, inspect_snapshot, layout, no_duplicates, require, stage, verify_runtime,
)

SOURCE = Path(__file__).resolve().parents[1]
GENERATED = {T + name for name in ("typed-lock-inventory.json", "typed-runtime-notices.txt",
             "typed-commit.txt", "typed-build.sha256", "dist/typed-views.js", "dist/typed-views.css")}
NOTICES = {"licenses/rust-inventory.json", "licenses/rust-notices.txt"}


def bounded(path, limit=8 * MIB):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= limit, "Invalid release input")
        data = stream.read(limit + 1)
        require(len(data) == info.st_size, "Release input changed")
        return data


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.check_output(["git", *args], cwd=SOURCE)


def validate_typed(payload, commit):
    require(payload[T + "typed-commit.txt"] == (commit + "\n").encode(), "Wrong frontend revision")
    remaining = (GENERATED | {T + "package-lock.json"}) - {T + "typed-build.sha256"}
    for line in payload[T + "typed-build.sha256"].decode().splitlines():
        checksum, name = line.split("  ")
        key = T + name
        require(key in remaining and digest(payload[key]) == checksum, "Unexpected frontend asset")
        remaining.remove(key)
    require(not remaining, "Incomplete frontend evidence")


def assemble(args, *, rehearsal=False):
    require(COMMIT.fullmatch(args.commit) and git("rev-parse", "HEAD").decode().strip() == args.commit,
            "Wrong checkout")
    require(not git("status", "--porcelain", "--untracked-files=no"), "Tracked checkout changed")
    payload = {}
    for name in sorted(layout(True, rehearsal)[0]):
        if name == BIN:
            data = bounded(SOURCE / R / "target/release" / Path(BIN).name, 512 * MIB)
            require(data[:6] == b"\x7fELF\x02\x01" and data[18:20] == b"\x3e\x00" and
                    digest(data) == args.binary_sha256, "Wrong release binary")
        elif name in GENERATED:
            data = bounded(args.typed / name[len(T):])
        elif name in NOTICES or name == DRAFT_NOTICE:
            # Candidate text never receives the reviewed filename, even inside the archive.
            filename = "notices-draft.txt" if name == DRAFT_NOTICE else Path(name).name
            data = bounded(args.licenses / filename)
        else:
            data = git("show", args.commit + ":" + name)
            require(data == bounded(SOURCE / name), "Source mismatch")
        payload[name] = data
    validate_typed(payload, args.commit)
    inventory = json.loads(payload["licenses/rust-inventory.json"], object_pairs_hook=no_duplicates)
    require(inventory["schemaVersion"] == 1 and inventory["packages"], "Missing inventory")
    locked = tomllib.loads(payload[R + "Cargo.lock"].decode())["package"]
    expected = sorted((p["name"], p["version"], "crates.io" if "source" in p else "local-research-package")
                      for p in locked)
    actual = sorted((p["name"], p["version"], p["source"]) for p in inventory["packages"])
    require(expected == actual, "Inventory differs from lock")
    notices = payload[DRAFT_NOTICE if rehearsal else "licenses/rust-notices.txt"].decode()
    for name, version, origin in actual:
        if origin == "crates.io":
            require(f"--- {name}-{version} / " in notices, "Missing Rust notice entry")
    schema = "vahedchi-scoped-release-rehearsal-v1" if rehearsal else "vahedchi-scoped-release-v1"
    manifest = dict(schema=schema, syntheticOnly=True, publicationAllowed=False,
                    build="release", testedCommit=args.commit, platform="linux-x64",
                    node="26.15.0", playwright="1.66.0",
                    files=[dict(path=name, bytes=len(data), sha256=digest(data),
                                mode=0o755 if name == BIN else 0o644) for name, data in payload.items()])
    payload[MANIFEST] = json.dumps(manifest, sort_keys=True, separators=(",", ":")).encode()
    with tempfile.TemporaryDirectory(dir=args.archive.parent) as temp:
        path = Path(temp) / "archive"
        with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as output:
            with gzip.GzipFile(filename="", fileobj=output, mode="wb", mtime=0) as compressed:
                with tarfile.open(fileobj=compressed, mode="w|", format=tarfile.USTAR_FORMAT) as tar:
                    for directory in sorted(layout(True, rehearsal)[2]):
                        header = tarfile.TarInfo(directory)
                        header.type, header.mode = tarfile.DIRTYPE, 0o700
                        tar.addfile(header)
                    for name, data in sorted(payload.items()):
                        header = tarfile.TarInfo(ROOT + "/" + name)
                        header.size = len(data)
                        header.mode = 0o755 if name == BIN else 0o644
                        tar.addfile(header, io.BytesIO(data))
            output.flush()
            os.fsync(output.fileno())
        checksum = digest(bounded(path, 160 * MIB))
        with authenticated_snapshot(path, checksum, args.commit) as snapshot:
            inspect_snapshot(snapshot, args.commit, release=True, rehearsal=rehearsal)
        os.link(path, args.archive)
    parent = os.open(args.archive.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(parent)
    finally:
        os.close(parent)
    print(checksum)


def verify_release(args, *, rehearsal=False):
    with authenticated_snapshot(args.archive, args.sha256, args.commit) as snapshot:
        count = inspect_snapshot(snapshot, args.commit, release=True, rehearsal=rehearsal)
    profile = "Non-promotable release rehearsal" if rehearsal else "Release profile"
    print(f"{profile} verified against trusted checksum, {count} payload files, no extraction.")


def review_identity(args):
    """Derive the scope inputs from a full authenticated archive without staging it."""
    with authenticated_snapshot(args.archive, args.sha256, args.commit) as snapshot:
        return inspect_snapshot(snapshot, args.commit, release=True, identity_sha=args.sha256)


def promote(args):
    require(COMMIT.fullmatch(args.commit) and HEX.fullmatch(args.sha256), "Invalid release identity")
    subprocess.run(["node", str(SOURCE / "scripts/review-gates.cjs"), args.commit, args.sha256,
                    args.scope_sha256, str(args.trust), str(args.decisions),
                    "--checkpoint", str(args.checkpoint)], check=True)
    # Full review trees are off-host only and require explicit opt-in.
    runtime_only = not getattr(args, "review_only", False)
    stage(args.archive, args.sha256, args.commit, args.destination, release=True, runtime_only=runtime_only)
    print("Signed reviews matched. Private runtime projection staged." if runtime_only else
          "Signed reviews matched. Private candidate staged.")
    if runtime_only:
        root = args.destination / ROOT
        receipt_sha = digest(bounded(root / RUNTIME_RECEIPT, 128 * 1024))
        verify_runtime(root, receipt_sha, args.sha256, args.commit)
        print("Runtime receipt SHA-256: " + receipt_sha)
    print("Activation remains disabled.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    for action in ("review-identity", "assemble", "verify", "promote", "rehearse", "verify-rehearsal", "verify-runtime"):
        command = commands.add_parser(action)
        command.add_argument("archive", type=Path)
        command.add_argument("--commit", required=True)
        if action in ("assemble", "rehearse"):
            command.add_argument("--binary-sha256", required=True)
            command.add_argument("--typed", type=Path, required=True)
            command.add_argument("--licenses", type=Path, required=True)
        else:
            command.add_argument("--sha256", required=True)
        if action == "verify-runtime":
            command.add_argument("--receipt-sha256", required=True, help="Trusted off-host receipt digest")
            command.add_argument("--mapped-group", type=int, help="Explicit non-root service group GID; verify root-owned read-only mapped tree, never activate")
        if action == "promote":
            projection = command.add_mutually_exclusive_group()
            projection.add_argument("--runtime-only", action="store_true", help="Default: stage only runtime files and receipt; never activate")
            projection.add_argument("--review-only", action="store_true", help="Explicit off-host full review tree; never transfer to a runtime host")
            command.add_argument("--scope-sha256", required=True)
            for name in ("trust", "decisions", "checkpoint", "destination"):
                command.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    if args.action == "review-identity":
        print(json.dumps(review_identity(args), sort_keys=True))
    elif args.action == "promote":
        promote(args)
    elif args.action == "verify-runtime":
        mapping = {} if args.mapped_group is None else {"mapped_owner": 0, "mapped_group": args.mapped_group}
        count = verify_runtime(args.archive, args.receipt_sha256, args.sha256, args.commit, **mapping)
        print(f"Runtime projection verified: {count} exact payload files. Activation remains disabled.")
    elif args.action in ("assemble", "rehearse"):
        assemble(args, rehearsal=args.action == "rehearse")
    else:
        verify_release(args, rehearsal=args.action == "verify-rehearsal")
