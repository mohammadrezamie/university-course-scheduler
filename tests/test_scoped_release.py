"""Private release verification fixtures. No generated binary or host required."""
import hashlib
import contextlib
import io
import json
import os
import subprocess
import struct
import tempfile
from types import SimpleNamespace
from unittest.mock import patch
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_release import GENERATED, T, assemble, validate_typed, verify_release
from scoped_candidate_preflight import BIN, DRAFT_NOTICE, R, ROOT, RELEASE_FILES, RUNTIME_FILES, RUNTIME_RECEIPT, layout, stage, verify_runtime
import scoped_release


class ReleaseInputs(unittest.TestCase):
    def test_isolated_profile(self):
        self.assertIn(BIN, RELEASE_FILES)
        self.assertIn("deploy/scoped/export-rehearsal.cjs", RELEASE_FILES)
        self.assertNotEqual(layout(True), layout(False))
        self.assertFalse(any("/tests/" in path or path.endswith((".sqlite", ".env", ".pem"))
                             for path in RELEASE_FILES))

    def test_promotion_requires_trusted_checkpoint(self):
        args = SimpleNamespace(commit="a" * 40, sha256="b" * 64, scope_sha256="c" * 64,
                               archive=Path("fixture.tar.gz"), trust=Path("trust.json"),
                               decisions=Path("journal"), checkpoint=Path("external/checkpoint.json"),
                               destination=Path("private-stage"))
        with patch.object(scoped_release.subprocess, "run",
                          side_effect=subprocess.CalledProcessError(1, ["node"])) as check, \
                patch.object(scoped_release, "stage") as stage_mock:
            with self.assertRaises(subprocess.CalledProcessError):
                scoped_release.promote(args)
            self.assertEqual(check.call_args.args[0][-2:], ["--checkpoint", str(args.checkpoint)])
            stage_mock.assert_not_called()
        del args.checkpoint
        with patch.object(scoped_release, "stage") as stage_mock:
            with self.assertRaises(AttributeError):
                scoped_release.promote(args)
            stage_mock.assert_not_called()

    def test_typed_inputs(self):
        commit = "a" * 40
        manifest = T + "typed-build.sha256"
        payload = {name: b"synthetic" for name in GENERATED | {T + "package-lock.json"}}
        payload[T + "typed-commit.txt"] = (commit + "\n").encode()
        entries = [hashlib.sha256(data).hexdigest() + "  " + name[len(T):]
                   for name, data in payload.items() if name != manifest]
        payload[manifest] = "\n".join(entries).encode()
        validate_typed(payload, commit)
        for replacement in [entries[:-1], entries + entries[:1], entries + ["a" * 64 + "  ../outside"]]:
            with self.assertRaises(ValueError):
                validate_typed({**payload, manifest: "\n".join(replacement).encode()}, commit)
        with self.assertRaises(ValueError):
            validate_typed(payload, "b" * 40)
        with self.assertRaises(ValueError):
            validate_typed({**payload, T + "dist/typed-views.js": b"changed"}, commit)

    def test_rehearsal_is_not_a_release(self):
        commit = "a" * 40
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            source = root / "source"
            typed = root / "typed"
            licenses = root / "private"
            for directory in (source, typed, licenses):
                directory.mkdir()
            def put(path, data):
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            # Synthetic ELF header fixture only. Never executed.
            binary = bytearray(64)
            binary[:6] = b"\x7fELF\x02\x01"
            binary[18:20] = b"\x3e\x00"
            put(source / R / "target/release" / Path(BIN).name, binary)
            for name in RELEASE_FILES - GENERATED - {BIN, "licenses/rust-inventory.json", "licenses/rust-notices.txt"}:
                put(source / name, b"synthetic source")
            put(source / R / "Cargo.lock", b'[[package]]\nname = "fixture"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n')
            for name in GENERATED - {T + "typed-build.sha256"}:
                put(typed / name[len(T):], (commit + "\n").encode() if name.endswith("typed-commit.txt") else b"synthetic typed asset")
            entries = []
            for name in sorted((GENERATED | {T + "package-lock.json"}) - {T + "typed-build.sha256"}):
                data = (source / name).read_bytes() if name.endswith("package-lock.json") else (typed / name[len(T):]).read_bytes()
                entries.append(hashlib.sha256(data).hexdigest() + "  " + name[len(T):])
            put(typed / "typed-build.sha256", ("\n".join(entries) + "\n").encode())
            put(licenses / "rust-inventory.json", json.dumps({"schemaVersion": 1, "packages": [
                {"name": "fixture", "version": "1.0.0", "source": "crates.io"}]}).encode())
            put(licenses / "notices-draft.txt", b"--- fixture-1.0.0 / LICENSE ---\nSynthetic candidate text only\n")
            def git(*args):
                if args[0] == "rev-parse":
                    return commit.encode()
                if args[0] == "status":
                    return b""
                return (source / args[1].split(":", 1)[1]).read_bytes()
            def build(name, rehearsal):
                args = SimpleNamespace(archive=root / name, commit=commit,
                    binary_sha256=hashlib.sha256(binary).hexdigest(), typed=typed, licenses=licenses)
                with patch.object(scoped_release, "SOURCE", source), patch.object(scoped_release, "git", git):
                    with contextlib.redirect_stdout(io.StringIO()):
                        assemble(args, rehearsal=rehearsal)
                args.sha256 = hashlib.sha256(args.archive.read_bytes()).hexdigest()
                return args
            a = build("draft.tar.gz", True)
            b = build("draft-second.tar.gz", True)
            self.assertEqual(a.sha256, b.sha256)
            self.assertIn(DRAFT_NOTICE, layout(True, True)[0])
            self.assertNotIn("licenses/rust-notices.txt", layout(True, True)[0])
            with contextlib.redirect_stdout(io.StringIO()):
                verify_release(a, rehearsal=True)
            with self.assertRaises(ValueError):
                verify_release(a)
            dest = root / "refused"
            with self.assertRaises(ValueError):
                stage(a.archive, a.sha256, commit, dest, release=True)
            self.assertFalse(dest.exists())
            with self.assertRaises(FileNotFoundError):
                build("missing-reviewed.tar.gz", False)
            put(licenses / "rust-notices.txt", b"--- fixture-1.0.0 / LICENSE ---\nSynthetic reviewed fixture only\n")
            reviewed = build("reviewed-fixture.tar.gz", False)
            with contextlib.redirect_stdout(io.StringIO()):
                verify_release(reviewed)
            with self.assertRaises(ValueError):
                verify_release(reviewed, rehearsal=True)
            self.assertTrue(RUNTIME_FILES < RELEASE_FILES)
            self.assertFalse(any(name.endswith(("Cargo.lock", "package-lock.json", "typed-build.sha256", "typed-commit.txt", "inventory.json")) for name in RUNTIME_FILES))
            refused = root / "runtime-refused"
            with self.assertRaises(ValueError):
                stage(a.archive, a.sha256, commit, refused, release=True, runtime_only=True)
            self.assertFalse(refused.exists())
            with self.assertRaises(ValueError):
                stage(reviewed.archive, reviewed.sha256, commit, refused, runtime_only=True)
            self.assertFalse(refused.exists())
            before = set(root.rglob("*"))
            identity = scoped_release.review_identity(reviewed)
            self.assertEqual(before, set(root.rglob("*")))
            self.assertEqual(identity["runtimeBinarySha256"], hashlib.sha256(binary).hexdigest())
            self.assertEqual(identity["fileCount"], len(RUNTIME_FILES))
            for key in ("activationAllowed", "publicationAllowed", "transferAllowed"):
                self.assertIs(identity[key], False)
            for invalid in (a, SimpleNamespace(archive=reviewed.archive, commit="f" * 40, sha256=reviewed.sha256),
                            SimpleNamespace(archive=reviewed.archive, commit=commit, sha256="f" * 64)):
                with self.assertRaises(ValueError):
                    scoped_release.review_identity(invalid)
            dest = root / "runtime"
            try:
                self.assertEqual(stage(reviewed.archive, reviewed.sha256, commit, dest, release=True, runtime_only=True), len(RUNTIME_FILES))
                payload = dest / ROOT
                self.assertEqual({str(p.relative_to(payload)) for p in payload.rglob("*") if p.is_file()}, RUNTIME_FILES | {RUNTIME_RECEIPT})
                receipt = json.loads((payload / RUNTIME_RECEIPT).read_bytes())
                self.assertEqual(receipt["sourceArchiveSha256"], reviewed.sha256)
                self.assertEqual(receipt["testedCommit"], commit)
                self.assertFalse(receipt["publicationAllowed"])
                self.assertTrue(receipt["syntheticOnly"])
                self.assertEqual([x["path"] for x in receipt["files"]], sorted(RUNTIME_FILES))
                for item in receipt["files"]:
                    file = payload / item["path"]
                    self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), item["sha256"])
                    self.assertEqual(file.stat().st_mode & 0o777, 0o500 if item["path"] == BIN else 0o400)
                    self.assertEqual(file.stat().st_mode & 0o777, item["mode"])
                receipt_sha = hashlib.sha256((payload / RUNTIME_RECEIPT).read_bytes()).hexdigest()
                self.assertEqual(identity["runtimeManifestSha256"], receipt_sha)
                self.assertEqual(identity["archiveSha256"], reviewed.sha256)
                self.assertEqual(identity["commit"], commit)
                def verify_projection():
                    return verify_runtime(payload, receipt_sha, reviewed.sha256, commit)
                self.assertEqual(verify_projection(), len(RUNTIME_FILES))
                for wrong in [(("0" * 64), reviewed.sha256, commit),
                              (receipt_sha, "0" * 64, commit), (receipt_sha, reviewed.sha256, "0" * 40)]:
                    with self.assertRaises(ValueError):
                        verify_runtime(payload, *wrong)
                victim = payload / "LICENSE"
                original = victim.read_bytes()
                victim.chmod(0o600)
                victim.write_bytes(b"tampered")
                victim.chmod(0o400)
                with self.assertRaises(ValueError):
                    verify_projection()
                victim.chmod(0o600)
                victim.write_bytes(original)
                with self.assertRaises(ValueError):
                    verify_projection()
                victim.chmod(0o400)
                payload.chmod(0o700)
                try:
                    extra = payload / ".git"
                    extra.mkdir()
                    payload.chmod(0o500)
                    with self.assertRaisesRegex(ValueError, "Unexpected or missing runtime entry"):
                        verify_projection()
                    payload.chmod(0o700)
                    extra.rmdir()
                    victim.unlink()
                    payload.chmod(0o500)
                    with self.assertRaisesRegex(ValueError, "Unexpected or missing runtime entry"):
                        verify_projection()
                    payload.chmod(0o700)
                    victim.symlink_to(payload / RUNTIME_RECEIPT)
                    payload.chmod(0o500)
                    with self.assertRaises(OSError):
                        verify_projection()
                    payload.chmod(0o700)
                    victim.unlink()
                    os.link(payload / RUNTIME_RECEIPT, victim)
                    payload.chmod(0o500)
                    with self.assertRaises(ValueError):
                        verify_projection()
                    payload.chmod(0o700)
                    victim.unlink()
                    victim.write_bytes(original)
                    victim.chmod(0o400)
                finally:
                    payload.chmod(0o500)
                self.assertEqual(verify_projection(), len(RUNTIME_FILES))
                with self.assertRaises(FileExistsError):
                    stage(reviewed.archive, reviewed.sha256, commit, dest, release=True, runtime_only=True)
                self.assertEqual(json.loads((payload / RUNTIME_RECEIPT).read_bytes()), receipt)
                # The private receipt remains unchanged. Map a disposable copy
                # in-place for this test only; a real host uses a separate tree.
                if sys.platform == "linux" and hasattr(os, "listxattr"):
                    uid, gid = os.geteuid(), os.getegid() or 65534
                    for directory, _, filenames in os.walk(payload):
                        os.chown(directory, -1, gid)
                        os.chmod(directory, 0o550)
                        for filename in filenames:
                            entry = Path(directory) / filename
                            os.chown(entry, -1, gid)
                            entry.chmod(0o550 if entry == payload / BIN else 0o440)
                    def mapped(**overrides):
                        options = {"mapped_owner": uid, "mapped_group": gid, **overrides}
                        return verify_runtime(payload, receipt_sha, reviewed.sha256, commit, **options)
                    self.assertEqual(mapped(), len(RUNTIME_FILES))
                    self.assertEqual(json.loads((payload / RUNTIME_RECEIPT).read_bytes()), receipt)
                    with self.assertRaises(ValueError):
                        verify_projection()
                    for overrides in ({"mapped_owner": uid + 1}, {"mapped_group": gid + 1},
                                      {"mapped_group": 0}, {"mapped_group": None}):
                        with self.assertRaises(ValueError):
                            mapped(**overrides)
                    for mode in (0o400, 0o460, 0o444, 0o640):
                        victim.chmod(mode)
                        with self.assertRaises(ValueError):
                            mapped()
                    victim.chmod(0o440)
                    payload.chmod(0o750)
                    with self.assertRaises(ValueError):
                        mapped()
                    payload.chmod(0o550)
                    # Linux POSIX ACL xattr ABI, version 2. A named user
                    # with read permission can bypass the intended group-only
                    # contract without changing the visible 0440 mode.
                    def acl(perms):
                        entries = [(1, perms, 0xffffffff), (2, perms, uid + 1),
                                   (4, perms, 0xffffffff), (16, perms, 0xffffffff),
                                   (32, 0, 0xffffffff)]
                        return struct.pack("<I", 2) + b"".join(struct.pack("<HHI", *e) for e in entries)
                    os.setxattr(victim, "system.posix_acl_access", acl(4))
                    try:
                        self.assertEqual(victim.stat().st_mode & 0o777, 0o440)
                        with self.assertRaisesRegex(ValueError, "Unexpected mapped ACL"):
                            mapped()
                    finally:
                        os.removexattr(victim, "system.posix_acl_access")
                    os.setxattr(payload, "system.posix_acl_default", acl(5))
                    try:
                        with self.assertRaisesRegex(ValueError, "Unexpected mapped ACL"):
                            mapped()
                    finally:
                        os.removexattr(payload, "system.posix_acl_default")
                    self.assertEqual(mapped(), len(RUNTIME_FILES))
                    if uid == 0:
                        # Two synthetic service identities, with the dedicated
                        # supplementary group, and an unrelated identity.
                        # Only run this privilege-drop fixture as root in a
                        # disposable test environment; never change accounts.
                        root.chmod(0o755)
                        dest.chmod(0o755)
                        for actor, member in ((65530, True), (65531, True), (65532, False)):
                            pid = os.fork()
                            if pid == 0:
                                try:
                                    os.setgroups([gid] if member else [])
                                    os.setgid(actor)
                                    os.setuid(actor)
                                    if os.access(payload, os.W_OK) or os.access(victim, os.W_OK):
                                        os._exit(1)
                                    if os.access(victim, os.R_OK) != member or os.access(payload / BIN, os.X_OK) != member:
                                        os._exit(2)
                                    if member and victim.read_bytes() != original:
                                        os._exit(3)
                                    os._exit(0)
                                except BaseException:
                                    os._exit(4)
                            _, status = os.waitpid(pid, 0)
                            self.assertEqual(status, 0)
            finally:
                if dest.exists():
                    for directory, _, _ in os.walk(dest):
                        os.chmod(directory, 0o700)

    def test_renderer_inventory_has_bounded_headless_only_budget(self):
        import scoped_renderer_inventory as renderer_inventory
        self.assertEqual(renderer_inventory.MAX_BYTES, 768 * renderer_inventory.MIB)
        self.assertEqual(renderer_inventory.MAX_FILES, 5000)

    def test_renderer_excludes_development_material(self):
        from scoped_renderer_inventory import PACKAGE_ROOTS, permitted
        for package in PACKAGE_ROOTS:
            for path in ("README.md", "cli.js", "test.js", "test.mjs", "index.d.ts",
                         "bin/setup.sh", "types/index.js", "lib/tools/skills/example.md"):
                self.assertFalse(permitted(package + "/" + path, False), path)
            for path in ("bin", "types", "lib/tools/skills"):
                self.assertFalse(permitted(package + "/" + path, True), path)
            for path in ("LICENSE", "NOTICE", "ThirdPartyNotices.txt", "lib/server/index.js"):
                self.assertTrue(permitted(package + "/" + path, False), path)

    def test_renderer_inventory_transfer(self):
        from scoped_renderer_inventory import manifest_bytes, verify, REQUIRED
        commit = "a" * 40
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            root = base / "renderer"
            root.mkdir()
            names = REQUIRED | {"browsers/chromium_headless_shell-123/chrome-headless-shell-linux64/chrome-headless-shell"}
            for name in names:
                p = root / name
                p.parent.mkdir(parents=True, exist_ok=True)
                if name.endswith("/package.json"):
                    p.write_text(json.dumps({"name": p.parent.name, "version": "1.66.0"}))
                else:
                    p.write_bytes(b"synthetic fixture")
                p.chmod(0o500 if name == "node/bin/node" or name.endswith("/chrome-headless-shell") else 0o400)
            for directory, _, _ in os.walk(root, topdown=False):
                os.chmod(directory, 0o500)
            try:
                data = manifest_bytes(root, commit)
                receipt = base / "renderer-manifest.json"
                receipt.write_bytes(data)
                sha = hashlib.sha256(data).hexdigest()
                verify(root, commit, receipt, sha)
                self.assertEqual(data, manifest_bytes(root, commit))
                for extra in ("browsers/chromium-123/chrome", "browsers/ffmpeg-123/ffmpeg-linux"):
                    root.chmod(0o700)
                    (root / "browsers").chmod(0o700)
                    unexpected = root / extra
                    unexpected.parent.mkdir(parents=True, exist_ok=True)
                    unexpected.write_bytes(b"not required")
                    unexpected.chmod(0o500)
                    for directory, _, _ in os.walk(root, topdown=False):
                        os.chmod(directory, 0o500)
                    with self.assertRaises(ValueError):
                        verify(root, commit, receipt, sha)
                    root.chmod(0o700)
                    (root / "browsers").chmod(0o700)
                    unexpected.parent.chmod(0o700)
                    unexpected.unlink()
                    unexpected.parent.rmdir()
                    for directory, _, _ in os.walk(root, topdown=False):
                        os.chmod(directory, 0o500)
                for wrong_commit, wrong_sha in (("b" * 40, sha), (commit, "0" * 64)):
                    with self.assertRaises(ValueError):
                        verify(root, wrong_commit, receipt, wrong_sha)
                victim = root / "node/LICENSE"
                victim.chmod(0o600)
                victim.write_bytes(b"altered")
                victim.chmod(0o400)
                with self.assertRaises(ValueError):
                    verify(root, commit, receipt, sha)
                victim.chmod(0o600)
                victim.write_bytes(b"synthetic fixture")
                victim.chmod(0o400)
                root.chmod(0o700)
                extra = root / "package-lock.json"
                extra.write_text("{}")
                extra.chmod(0o400)
                root.chmod(0o500)
                with self.assertRaises(ValueError):
                    verify(root, commit, receipt, sha)
                root.chmod(0o700)
                extra.unlink()
                root.chmod(0o500)
                victim.parent.chmod(0o700)
                victim.unlink()
                victim.symlink_to(receipt)
                victim.parent.chmod(0o500)
                with self.assertRaises(ValueError):
                    verify(root, commit, receipt, sha)
                victim.parent.chmod(0o700)
                victim.unlink()
                victim.write_bytes(b"synthetic fixture")
                victim.chmod(0o400)
                victim.parent.chmod(0o500)
                verify(root, commit, receipt, sha)
                if sys.platform == "linux" and hasattr(os, "listxattr"):
                    uid, gid = os.geteuid(), os.getegid() or 65534
                    for directory, _, filenames in os.walk(root):
                        os.chown(directory, -1, gid)
                        os.chmod(directory, 0o550)
                        for filename in filenames:
                            entry = Path(directory) / filename
                            os.chown(entry, -1, gid)
                            entry.chmod(0o550 if entry.stat().st_mode & 0o100 else 0o440)
                    def mapped(**overrides):
                        options = {"mapped_owner": uid, "mapped_group": gid, **overrides}
                        verify(root, commit, receipt, sha, **options)
                    mapped()
                    self.assertEqual(receipt.read_bytes(), data)
                    with self.assertRaises(ValueError):
                        verify(root, commit, receipt, sha)
                    for options in ({"mapped_owner": uid + 1}, {"mapped_group": gid + 1},
                                    {"mapped_group": 0}, {"mapped_group": None}):
                        with self.assertRaises(ValueError):
                            mapped(**options)
                    for mode in (0o400, 0o444, 0o460, 0o550):
                        victim.chmod(mode)
                        with self.assertRaises(ValueError):
                            mapped()
                    victim.chmod(0o440)
                    # Named-user ACL with unchanged visible group permission.
                    acl = struct.pack("<I", 2) + b"".join(struct.pack("<HHI", *e) for e in
                        [(1, 4, 0xffffffff), (2, 4, uid + 1), (4, 4, 0xffffffff),
                         (16, 4, 0xffffffff), (32, 0, 0xffffffff)])
                    os.setxattr(victim, "system.posix_acl_access", acl)
                    try:
                        self.assertEqual(victim.stat().st_mode & 0o777, 0o440)
                        with self.assertRaisesRegex(ValueError, "Unexpected renderer ACL"):
                            mapped()
                    finally:
                        os.removexattr(victim, "system.posix_acl_access")
                    mapped()
                    # A directory default ACL is unsafe even without changing mode.
                    default_acl = struct.pack("<I", 2) + b"".join(struct.pack("<HHI", *e) for e in
                        [(1, 5, 0xffffffff), (2, 5, uid + 1), (4, 5, 0xffffffff),
                         (16, 5, 0xffffffff), (32, 0, 0xffffffff)])
                    os.setxattr(root, "system.posix_acl_default", default_acl)
                    try:
                        with self.assertRaisesRegex(ValueError, "Unexpected renderer ACL"):
                            mapped()
                    finally:
                        os.removexattr(root, "system.posix_acl_default")
                    mapped()
                    if uid == 0:
                        # Only a disposable Linux root test. Never create accounts,
                        # execute fixture bytes, or alter any host outside this tree.
                        base.chmod(0o755)
                        cli = Path(__file__).resolve().parents[1] / "scripts/scoped_renderer_inventory.py"
                        args = [sys.executable, str(cli), "verify", str(root),
                                "--commit", commit, "--manifest", str(receipt),
                                "--sha256", sha, "--mapped-group"]
                        subprocess.run(args + [str(gid)], check=True, capture_output=True)
                        self.assertNotEqual(subprocess.run(args + [str(gid + 1)],
                            capture_output=True).returncode, 0)
                        for actor, member in ((65530, True), (65531, True), (65532, False)):
                            pid = os.fork()
                            if pid == 0:
                                try:
                                    os.setgroups([gid] if member else [])
                                    os.setgid(actor)
                                    os.setuid(actor)
                                    if os.access(root, os.W_OK) or os.access(victim, os.W_OK):
                                        os._exit(1)
                                    if os.access(victim, os.R_OK) != member or os.access(root / "node/bin/node", os.X_OK) != member:
                                        os._exit(2)
                                    if member and victim.read_bytes() != b"synthetic fixture":
                                        os._exit(3)
                                    os._exit(0)
                                except BaseException:
                                    os._exit(4)
                            _, status = os.waitpid(pid, 0)
                            self.assertEqual(status, 0)
            finally:
                for directory, _, _ in os.walk(root):
                    os.chmod(directory, 0o700)

    def test_renderer_rebuild_comparison_denies_mismatched_evidence(self):
        from compare_renderer_rebuilds import compare
        commit = "a" * 40
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            a, b = root / "a", root / "b"
            a.mkdir()
            b.mkdir()
            manifest = {
                "sourceCommit": commit, "syntheticOnly": True, "publicationAllowed": False,
                "files": [{"path": "node/LICENSE", "type": "file", "mode": 256, "bytes": 12}]
            }
            smoke = {"syntheticOnly": True, "publicationAllowed": False, "sandboxRequested": True,
                     "offlinePage": True, "node": "26.15.0", "playwright": "1.66.0",
                     "chromium": "synthetic-version", "pngBytes": 12}
            def put_json(directory, name, value):
                (directory / name).write_text(json.dumps(value))
            for directory in (a, b):
                (directory / "tested-commit.txt").write_text(commit)
                (directory / "qualification-stage.txt").write_text(
                    "verified-transfer; sandbox-requested offline PNG smoke passed")
                (directory / "renderer-lock-candidate.json").write_text("{}")
                (directory / "renderer-lock.sha256").write_text(hashlib.sha256(b"{}").hexdigest())
                put_json(directory, "renderer-manifest.json", manifest)
                (directory / "renderer-manifest.sha256").write_text(
                    hashlib.sha256((directory / "renderer-manifest.json").read_bytes()).hexdigest())
                (directory / "renderer-archive.sha256").write_text("b" * 64)
                put_json(directory, "renderer-smoke.json", smoke)
                put_json(directory, "renderer-entrypoint.json", {"syntheticOnly": True,
                    "publicationAllowed": False, "packagedEntrypoint": True, "loopbackOnly": True,
                    "probes": 6, "backendRequests": 0, "gracefulStop": True})
                put_json(directory, "renderer-npm-audit.json", {"metadata": {"vulnerabilities": {
                    "high": 0, "critical": 0}}})
            self.assertTrue(compare(a, b, commit)["independentRebuildsMatched"])
            for name, content in (
                ("tested-commit.txt", "c" * 40),
                ("qualification-stage.txt", "pending"),
                ("renderer-lock-candidate.json", "changed"),
                ("renderer-manifest.json", "{}"),
                ("renderer-archive.sha256", "d" * 64),
                ("renderer-smoke.json", json.dumps(dict(smoke, sandboxRequested=False))),
                ("renderer-entrypoint.json", "{}"),
                ("renderer-npm-audit.json", json.dumps({"metadata": {"vulnerabilities": {
                    "high": 1, "critical": 0}}})),
            ):
                target = b / name
                original = target.read_bytes()
                target.write_text(content)
                try:
                    with self.assertRaises(ValueError):
                        compare(a, b, commit)
                finally:
                    target.write_bytes(original)
            self.assertTrue(compare(a, b, commit)["independentRebuildsMatched"])


if __name__ == "__main__":
    unittest.main()
