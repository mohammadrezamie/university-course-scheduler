import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import stat
import tarfile
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "scripts"))
sys.path.insert(0, str(REPO / "deploy" / "scoped"))

from scoped_candidate_preflight import BIN, ROOT, RUNTIME_FILES, RUNTIME_RECEIPT, verify_runtime
from scoped_runtime_bundle import pack_runtime_bundle
from receive_synthetic_candidate import receive_candidate

COMMIT = "a" * 40
SOURCE_ARCHIVE = "b" * 64
RUNTIME_GID = int(os.environ.get("VAHEDCHI_TEST_RUNTIME_GID", "1"))


def make_runtime_tree(parent):
    root = parent / ROOT
    root.mkdir(mode=0o700)
    files = []
    for name in sorted(RUNTIME_FILES):
        path = root / name
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        data = (b"\x7fELF\x02\x01" + b"\x00" * 12 + b"\x3e\x00" + b"synthetic-only-binary") if name == BIN else ("fixture:" + name).encode()
        path.write_bytes(data)
        mode = 0o500 if name == BIN else 0o400
        path.chmod(mode)
        files.append({"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "mode": mode})
    receipt = {"schema": "vahedchi-runtime-projection-v1", "testedCommit": COMMIT,
        "sourceArchiveSha256": SOURCE_ARCHIVE, "syntheticOnly": True,
        "publicationAllowed": False, "files": files}
    raw = json.dumps(receipt, sort_keys=True, separators=(",", ":")).encode()
    (root / RUNTIME_RECEIPT).write_bytes(raw)
    (root / RUNTIME_RECEIPT).chmod(0o400)
    for directory, _, _ in os.walk(root, topdown=False):
        Path(directory).chmod(0o500)
    root.chmod(0o500)
    return root, hashlib.sha256(raw).hexdigest()


def make_fixture(parent):
    parent.chmod(0o700)
    source_parent = parent / "source"
    source_parent.mkdir(mode=0o700)
    root, receipt_sha = make_runtime_tree(source_parent)
    incoming = parent / "incoming"
    incoming.mkdir(mode=0o700)
    bundle = incoming / "runtime.tar.gz"
    bundle_sha = pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, bundle)
    candidate_root = parent / "vahedchi-scoped-candidates"
    candidate_root.mkdir(mode=0o750)
    return {"root": root, "receipt": receipt_sha, "incoming": incoming,
            "bundle": bundle, "bundle_sha": bundle_sha, "candidate_root": candidate_root}


def repack(source, destination, mutate=None, extra=None, symlink=False, unapproved_path=False):
    receipt_override = None
    if unapproved_path:
        with tarfile.open(source, "r:gz") as source_archive:
            raw_receipt = source_archive.extractfile(ROOT + "/" + RUNTIME_RECEIPT).read()
        receipt = json.loads(raw_receipt)
        target = next(item for item in receipt["files"] if item["path"] == "LICENSE")
        target["path"] = "UNAPPROVED.txt"
        receipt["files"] = sorted(receipt["files"], key=lambda item: item["path"])
        receipt_override = json.dumps(receipt, sort_keys=True, separators=(",", ":")).encode()
    with tarfile.open(source, "r:gz") as original, destination.open("xb") as raw:
        with gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=9) as compressed:
            with tarfile.open(fileobj=compressed, mode="w|", format=tarfile.USTAR_FORMAT) as output:
                for member in original.getmembers():
                    if member.name == ROOT + "/" + RUNTIME_RECEIPT and receipt_override is not None:
                        member.size = len(receipt_override)
                        output.addfile(member, io.BytesIO(receipt_override))
                    elif member.isfile():
                        data = original.extractfile(member).read()
                        if mutate and mutate in member.name:
                            data = bytes([data[0] ^ 1]) + data[1:]
                        if unapproved_path and member.name == ROOT + "/LICENSE":
                            member.name = ROOT + "/UNAPPROVED.txt"
                        output.addfile(member, io.BytesIO(data))
                    else:
                        output.addfile(member)
                if extra:
                    info = tarfile.TarInfo(extra)
                    info.size = 1
                    info.mode = 0o400
                    info.uid = info.gid = info.mtime = 0
                    info.uname = info.gname = ""
                    output.addfile(info, io.BytesIO(b"x"))
                if symlink:
                    info = tarfile.TarInfo(ROOT + "/untrusted-link")
                    info.type = tarfile.SYMTYPE
                    info.linkname = "../../etc/passwd"
                    info.mode = 0o777
                    info.uid = info.gid = info.mtime = 0
                    info.uname = info.gname = ""
                    output.addfile(info)
    destination.chmod(0o600)
    return hashlib.sha256(destination.read_bytes()).hexdigest()


class CandidateReceiverTests(unittest.TestCase):
    def test_stages_exact_candidate_immutably_without_activation(self):
        with tempfile.TemporaryDirectory(dir="/root") as temporary:
            f = make_fixture(Path(temporary))
            result = receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                       f["receipt"], f["candidate_root"], RUNTIME_GID)
            final = f["candidate_root"] / COMMIT
            self.assertTrue(final.is_dir())
            self.assertEqual(result["fileCount"], len(RUNTIME_FILES))
            self.assertEqual(result["activated"], False)
            self.assertEqual(result["syntheticOnly"], True)
            self.assertEqual(result["publicationAllowed"], False)
            self.assertEqual(result["incomingBundleRemoved"], True)
            self.assertFalse(f["bundle"].exists())
            verify_runtime(final, f["receipt"], SOURCE_ARCHIVE, COMMIT,
                           mapped_owner=0, mapped_group=RUNTIME_GID)
            st = final.stat()
            self.assertEqual((st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)), (0, RUNTIME_GID, 0o550))
            self.assertFalse((f["candidate_root"] / "current").exists())
            self.assertEqual({p.name for p in f["candidate_root"].iterdir()}, {COMMIT})

    def test_rejects_wrong_bundle_commit_source_and_receipt_identities(self):
        with tempfile.TemporaryDirectory(dir="/root") as temporary:
            f = make_fixture(Path(temporary))
            bad = [
                ("0" * 64, COMMIT, SOURCE_ARCHIVE, f["receipt"]),
                (f["bundle_sha"], "c" * 40, SOURCE_ARCHIVE, f["receipt"]),
                (f["bundle_sha"], COMMIT, "d" * 64, f["receipt"]),
                (f["bundle_sha"], COMMIT, SOURCE_ARCHIVE, "e" * 64),
            ]
            for bundle_sha, commit, source_sha, receipt_sha in bad:
                with self.assertRaises((ValueError, OSError, AssertionError)):
                    receive_candidate(f["bundle"], bundle_sha, commit, source_sha,
                                      receipt_sha, f["candidate_root"], RUNTIME_GID)
                self.assertEqual(list(f["candidate_root"].iterdir()), [])
                self.assertTrue(f["bundle"].exists())

    def test_never_overwrites_an_existing_commit(self):
        with tempfile.TemporaryDirectory(dir="/root") as temporary:
            f = make_fixture(Path(temporary))
            receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                              f["receipt"], f["candidate_root"], RUNTIME_GID)
            final = f["candidate_root"] / COMMIT
            binary = final / BIN
            before = hashlib.sha256(binary.read_bytes()).hexdigest()
            with self.assertRaises(ValueError):
                receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                  f["receipt"], f["candidate_root"], RUNTIME_GID)
            self.assertEqual(hashlib.sha256(binary.read_bytes()).hexdigest(), before)
            self.assertEqual({p.name for p in f["candidate_root"].iterdir()}, {COMMIT})

    def test_rejects_tampered_payload_extra_path_and_symlink(self):
        with tempfile.TemporaryDirectory(dir="/root") as temporary:
            f = make_fixture(Path(temporary))
            cases = [
                ("tampered.tar.gz", {"mutate": "LICENSE"}),
                ("extra.tar.gz", {"extra": ROOT + "/unexpected.txt"}),
                ("traversal.tar.gz", {"extra": ROOT + "/../outside"}),
                ("link.tar.gz", {"symlink": True}),
            ]
            for filename, options in cases:
                destination = f["incoming"] / filename
                digest = repack(f["bundle"], destination, **options)
                with self.assertRaises((ValueError, OSError, AssertionError, tarfile.TarError)):
                    receive_candidate(destination, digest, COMMIT, SOURCE_ARCHIVE,
                                      f["receipt"], f["candidate_root"], RUNTIME_GID)
                self.assertEqual(list(f["candidate_root"].iterdir()), [])
                self.assertTrue(destination.exists())

    def test_rejects_unapproved_runtime_path_even_with_recomputed_receipt_hash(self):
        with tempfile.TemporaryDirectory(dir="/root") as temporary:
            f = make_fixture(Path(temporary))
            destination = f["incoming"] / "unapproved-path.tar.gz"
            bundle_sha = repack(f["bundle"], destination, unapproved_path=True)
            with tarfile.open(destination, "r:gz") as archive:
                receipt_bytes = archive.extractfile(ROOT + "/" + RUNTIME_RECEIPT).read()
            receipt_sha = hashlib.sha256(receipt_bytes).hexdigest()
            with self.assertRaisesRegex(ValueError, "allowlist"):
                receive_candidate(destination, bundle_sha, COMMIT, SOURCE_ARCHIVE,
                                  receipt_sha, f["candidate_root"], RUNTIME_GID)
            self.assertEqual(list(f["candidate_root"].iterdir()), [])
            self.assertTrue(destination.exists())

    def test_requires_dedicated_root_and_non_root_runtime_group(self):
        with tempfile.TemporaryDirectory(dir="/root") as temporary:
            f = make_fixture(Path(temporary))
            with self.assertRaises((ValueError, OSError, AssertionError)):
                receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                  f["receipt"], f["candidate_root"], 0)
            wrong = Path(temporary) / "public"
            wrong.mkdir(mode=0o750)
            with self.assertRaises((ValueError, OSError, AssertionError)):
                receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                  f["receipt"], wrong, RUNTIME_GID)
            current = f["candidate_root"] / "current"
            current.symlink_to(COMMIT)
            with self.assertRaises((ValueError, OSError, AssertionError)):
                receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                  f["receipt"], f["candidate_root"], RUNTIME_GID)
            current.unlink()
            f["candidate_root"].chmod(0o770)
            with self.assertRaises((ValueError, OSError, AssertionError)):
                receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                  f["receipt"], f["candidate_root"], RUNTIME_GID)
            f["candidate_root"].chmod(0o750)
            f["bundle"].chmod(0o644)
            with self.assertRaises((ValueError, OSError, AssertionError)):
                receive_candidate(f["bundle"], f["bundle_sha"], COMMIT, SOURCE_ARCHIVE,
                                  f["receipt"], f["candidate_root"], RUNTIME_GID)


if __name__ == "__main__":
    unittest.main()