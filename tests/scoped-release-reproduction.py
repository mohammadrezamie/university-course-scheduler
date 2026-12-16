"""Validation mission only. Exercise two real assemblies from the same qualified inputs."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--binary-sha256", required=True)
    parser.add_argument("--typed", required=True)
    parser.add_argument("--licenses", required=True)
    args = parser.parse_args()
    tool = [sys.executable, str(Path(__file__).resolve().parents[1] / "scripts/scoped_release.py")]
    with tempfile.TemporaryDirectory() as temp:
        expected = None
        for index in range(2):
            archive = Path(temp) / f"release-{index}.tar.gz"
            command = [*tool, "assemble", archive, "--commit", args.commit,
                       "--binary-sha256", args.binary_sha256, "--typed", args.typed, "--licenses", args.licenses]
            checksum = subprocess.check_output(command, text=True).strip()
            with archive.open("rb") as stream:
                actual = hashlib.file_digest(stream, "sha256").hexdigest()
            if actual != checksum or (expected is not None and actual != expected):
                raise ValueError("Non-reproducible archive")
            expected = actual
            verify = [*tool, "verify", archive, "--commit", args.commit, "--sha256", checksum]
            subprocess.run(verify, check=True)
            if subprocess.run(command, stderr=subprocess.DEVNULL).returncode == 0:
                raise ValueError("Overwrote existing archive")
            with archive.open("ab") as stream:
                stream.write(b"changed")
            if subprocess.run(verify, stderr=subprocess.DEVNULL).returncode == 0:
                raise ValueError("Accepted modified archive")
        print(expected)


if __name__ == "__main__":
    main()
