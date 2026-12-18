"""Off-host regression replay of #203. Never stage a release or create a receipt."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile

from scoped_candidate_preflight import (
    BIN, ROOT, T, authenticated_snapshot, inspect_snapshot, require,
)

COMMIT = "efa539021dfd6a8245ea27408298f87566c5b70b"
ARCHIVE = "7282a6716c25db3e8cd94dd90e80d5298b68cad26f146e0a9052bebc0cda4292"
BINARY = "fe1c8c724dbe730bb716b73440d1e97814f775ef75c04cdeefae84b85e4f36c9"


def replay(path):
    require(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=Path.cwd(), text=True).strip() == COMMIT, "Run from the pinned alpha checkout")
    repo = Path.cwd()
    require(os.geteuid() != 0, "Use a disposable non-root test account")
    with tempfile.TemporaryDirectory() as work:
        base = Path(work)
        executable = base / Path(BIN).name
        with authenticated_snapshot(path, ARCHIVE, COMMIT) as snapshot:
            inspect_snapshot(snapshot, COMMIT, release=True, rehearsal=True)
            snapshot.seek(0)
            with tarfile.open(fileobj=snapshot, mode="r:gz") as archive:
                for name in (BIN, T + "dist/typed-views.css", T + "dist/typed-views.js"):
                    data = archive.extractfile(ROOT + "/" + name).read()
                    if name == BIN:
                        require(hashlib.sha256(data).hexdigest() == BINARY, "Wrong executable")
                    (base / Path(name).name).write_bytes(data)
        executable.chmod(0o500)
        env = dict(PATH=os.environ["PATH"], HOME=work, TMPDIR=work,
                   VAHEDCHI_TYPED_UI_DIR=work, VAHEDCHI_REPORT_ARTIFACTS=work,
                   VAHEDCHI_TEST_EXPORT_BRIDGE="1", VAHEDCHI_SYNTHETIC_ONLY="1")
        subprocess.run(["node", "research/laravel-rust-storage/tests/process-smoke.cjs",
                        str(executable)], cwd=repo, env=env, check=True, timeout=1200)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    replay(parser.parse_args().archive)
