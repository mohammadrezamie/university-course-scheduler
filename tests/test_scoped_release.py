"""Private release verification fixtures. No generated binary or host required."""
import hashlib
import contextlib
import io
import json
import subprocess
import tempfile
from types import SimpleNamespace
from unittest.mock import patch
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_release import GENERATED, T, assemble, validate_typed, verify_release
from scoped_candidate_preflight import BIN, DRAFT_NOTICE, R, ROOT, RELEASE_FILES, RUNTIME_FILES, RUNTIME_MANIFEST, layout, stage, verify_runtime_tree
import scoped_release


class ReleaseInputs(unittest.TestCase):
    def test_isolated_profile(self):
        self.assertIn(BIN, RELEASE_FILES)
        self.assertIn("deploy/scoped/export-rehearsal.cjs", RELEASE_FILES)
        self.assertNotEqual(layout(True), layout(False))
        self.assertTrue(RUNTIME_FILES < RELEASE_FILES)
        self.assertFalse(any("/tests/" in path or path.endswith(("Cargo.lock", "package-lock.json", "typed-build.sha256", "typed-lock-inventory.json", "typed-commit.txt")) for path in RUNTIME_FILES))
        self.assertFalse(any("/tests/" in path or path.endswith((".sqlite", ".env", ".pem"))
                             for path in RELEASE_FILES))

    def test_promotion_requires_trusted_checkpoint(self):
        args = SimpleNamespace(commit="a" * 40, sha256="b" * 64, scope_sha256="c" * 64,
                               archive=Path("fixture.tar.gz"), trust=Path("trust.json"),
                               decisions=Path("journal"), checkpoint=Path("external/checkpoint.json"),
                               destination=Path("private-stage"), runtime_only=True)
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
            runtime = root / "runtime-only"
            self.assertEqual(stage(reviewed.archive, reviewed.sha256, commit, runtime,
                                   release=True, runtime_only=True), len(RUNTIME_FILES))
            projected = runtime / ROOT
            self.assertEqual({str(p.relative_to(projected)) for p in projected.rglob("*") if p.is_file()},
                             RUNTIME_FILES | {RUNTIME_MANIFEST})
            receipt = json.loads((projected / RUNTIME_MANIFEST).read_text())
            self.assertEqual(receipt["reviewArchiveSha256"], reviewed.sha256)
            self.assertEqual(receipt["testedCommit"], commit)
            self.assertFalse(receipt["publicationAllowed"])
            self.assertEqual({entry["path"] for entry in receipt["files"]}, RUNTIME_FILES)
            for entry in receipt["files"]:
                file = projected / entry["path"]
                self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), entry["sha256"])
                self.assertEqual(file.stat().st_mode & 0o777, entry["mode"] & 0o500)
            receipt_sha = hashlib.sha256((projected / RUNTIME_MANIFEST).read_bytes()).hexdigest()
            self.assertEqual(verify_runtime_tree(projected, commit, reviewed.sha256, receipt_sha), len(RUNTIME_FILES))
            with self.assertRaises(ValueError):
                verify_runtime_tree(projected, commit, reviewed.sha256, "f" * 64)
            projected.chmod(0o700)
            (projected / ".git").mkdir()
            projected.chmod(0o500)
            with self.assertRaises(ValueError):
                verify_runtime_tree(projected, commit, reviewed.sha256, receipt_sha)
            projected.chmod(0o700)
            (projected / ".git").rmdir()
            projected.chmod(0o500)
            victim = projected / "LICENSE"
            victim.chmod(0o600)
            victim.write_bytes(b"tampered")
            victim.chmod(0o400)
            with self.assertRaises(ValueError):
                verify_runtime_tree(projected, commit, reviewed.sha256, receipt_sha)
            with self.assertRaises(FileExistsError):
                stage(reviewed.archive, reviewed.sha256, commit, runtime, release=True, runtime_only=True)
            for name, archive, checksum, release in (
                ("draft-runtime", a.archive, a.sha256, True),
                ("bad-digest", reviewed.archive, "f" * 64, True),
                ("debug-runtime", reviewed.archive, reviewed.sha256, False),
            ):
                target = root / name
                with self.assertRaises(ValueError):
                    stage(archive, checksum, commit, target, release=release, runtime_only=True)
                self.assertFalse(target.exists())


if __name__ == "__main__":
    unittest.main()
