"""Private off-host packaging. No transfer, signing, public release or service activation."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
from types import SimpleNamespace

from scoped_candidate_preflight import ROOT, no_duplicates, require
from scoped_release import SOURCE, bounded, digest, promote, review_identity
from scoped_renderer_inventory import manifest_bytes, MAX_BYTES, MAX_FILES
from scoped_runtime_bundle import pack_runtime_bundle


def admission(args):
    command = ["node", SOURCE / "scripts/cd-admission-preflight.cjs", args.scope,
               args.trusted, args.trust, args.decisions, args.checkpoint, args.policy]
    result = subprocess.run(command, check=True, stdout=subprocess.PIPE, timeout=1800,
                            env={"PATH": os.environ["PATH"], "GITHUB_TOKEN": os.environ["GITHUB_TOKEN"]})
    approval = json.loads(result.stdout, object_pairs_hook=no_duplicates)
    raw = bounded(args.scope, 16384)
    scope = json.loads(raw, object_pairs_hook=no_duplicates)
    require(approval["schema"] == "vahedchi-cd-preflight-v1" and
            approval["reviewAndCiMatched"] is True and approval["transferAllowed"] is False and
            approval["activationAllowed"] is False and approval["scopeSha256"] == digest(raw) and
            approval["commit"] == scope["commit"] and approval["archiveSha256"] == scope["archiveSha256"],
            "Review scope mismatch")
    return scope, approval


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def render_archive(root, scope, dest):
    require(root.name == "renderer" and root.is_absolute() and root == root.resolve(strict=True),
            "Canonical renderer root required")
    manifest = manifest_bytes(root, scope["commit"])
    require(digest(manifest) == scope["rendererManifestSha256"], "Renderer inventory mismatch")
    parsed = json.loads(manifest)
    require(parsed["rootMode"] == 0o500 and all(
        item["mode"] in ((0o500,) if item["type"] == "directory" else (0o400, 0o500))
        for item in parsed["files"]), "Private renderer modes required")
    # Match the exact independently reproduced GNU tar bytes. Stream into private
    # storage so a changed source cannot grow the output without bound.
    command = ["tar", "--format=gnu", "--sort=name", "--mtime=@0", "--owner=0",
               "--group=0", "--numeric-owner", "-C", root.parent, "-cf", "-", "renderer"]
    with dest.open("xb") as output, subprocess.Popen(
            command, stdout=subprocess.PIPE, env={"PATH": os.environ["PATH"], "LC_ALL": "C"}) as proc:
        try:
            while chunk := proc.stdout.read(1024 * 1024):
                require(output.tell() + len(chunk) <= MAX_BYTES + MAX_FILES * 4096,
                        "Renderer archive exceeds bound")
                output.write(chunk)
            require(proc.wait(timeout=30) == 0, "Renderer archiving failed")
        finally:
            if proc.poll() is None:
                proc.kill()
        output.flush()
        os.fsync(output.fileno())
    require(checksum(dest) == scope["rendererArchiveSha256"] and
            manifest_bytes(root, scope["commit"]) == manifest, "Renderer archive mismatch")
    return manifest


def sync_directory(path):
    fd = os.open(path, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def package(args):
    dest = args.destination
    require(dest.is_absolute() and dest == dest.resolve() and not os.path.lexists(dest),
            "New canonical destination required")
    parent = dest.parent
    info = parent.stat()
    require(info.st_uid == os.geteuid() and stat.S_IMODE(info.st_mode) == 0o700,
            "Private output parent required")
    scope, first = admission(args)
    with tempfile.TemporaryDirectory(dir=parent, prefix=".pair-") as work:
        work = Path(work)
        stage = work / "projection"
        release = SimpleNamespace(archive=args.archive, commit=scope["commit"], sha256=scope["archiveSha256"],
            scope_sha256=first["scopeSha256"], decisions=args.decisions, trust=args.trust,
            checkpoint=args.checkpoint, destination=stage, review_only=False)
        identity = review_identity(release)
        require(all(identity[key] == scope[key] for key in ("runtimeBinarySha256", "runtimeManifestSha256")),
                "Reviewed runtime identity mismatch")
        promote(release)
        output = work / "pair"
        output.mkdir(mode=0o700)
        app = output / "vahedchi-runtime.tar.gz"
        renderer = output / "renderer.tar"
        app_sha = pack_runtime_bundle(stage / ROOT, release.commit, release.sha256,
                                      scope["runtimeManifestSha256"], app)
        render_archive(args.renderer, scope, renderer)
        expected = {app.name: app_sha, renderer.name: scope["rendererArchiveSha256"]}
        with (output / "SHA256SUMS").open("x") as stream:
            for name in sorted(expected):
                stream.write(f"{expected[name]}  {name}\n")
            stream.flush()
            os.fsync(stream.fileno())
        sync_directory(output)
        current, second = admission(args)
        require(current == scope and first["checkedAt"] <= second["checkedAt"] and
                all(first[key] == second[key] for key in ("scopeSha256", "checkpointSha256", "qualificationRuns")),
                "Review or CI changed during packaging")
        require(set(os.listdir(output)) == set(expected) | {"SHA256SUMS"} and
                all(checksum(output / name) == sha for name, sha in expected.items()),
                "Output changed before publication")
        # Linux renameat2 with RENAME_NOREPLACE prevents overwriting even an empty directory.
        rename = ctypes.CDLL(None, use_errno=True).renameat2
        if rename(-100, os.fsencode(output), -100, os.fsencode(dest), 1) != 0:
            raise OSError(ctypes.get_errno(), "Cannot commit private output")
        sync_directory(parent)
        return expected


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("scope", "trusted", "trust", "decisions", "checkpoint", "policy",
                 "archive", "renderer", "destination"):
        parser.add_argument("--" + name, type=Path, required=True)
    try:
        hashes = package(parser.parse_args())
        print(json.dumps({"sha256": hashes, "transferAllowed": False, "activationAllowed": False}))
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        parser.exit(1, "Private release packaging refused. Inspect protected inputs and output custody.\n")
