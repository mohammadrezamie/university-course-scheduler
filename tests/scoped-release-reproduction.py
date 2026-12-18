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
    parser.add_argument("--rehearsal", action="store_true", help="Private non-promotable draft-notice rehearsal")
    args = parser.parse_args()
    scripts = Path(__file__).resolve().parents[1] / "scripts"
    sys.path.insert(0, str(scripts))
    tool = [sys.executable, str(scripts / "scoped_release.py")]
    build_action = "rehearse" if args.rehearsal else "assemble"
    verify_action = "verify-rehearsal" if args.rehearsal else "verify"
    with tempfile.TemporaryDirectory() as temp:
        expected = None
        for index in range(2):
            archive = Path(temp) / f"release-{index}.tar.gz"
            command = [*tool, build_action, archive, "--commit", args.commit,
                       "--binary-sha256", args.binary_sha256, "--typed", args.typed, "--licenses", args.licenses]
            checksum = subprocess.check_output(command, text=True).strip()
            with archive.open("rb") as stream:
                actual = hashlib.file_digest(stream, "sha256").hexdigest()
            if actual != checksum or (expected is not None and actual != expected):
                raise ValueError("Non-reproducible archive")
            expected = actual
            verify = [*tool, verify_action, archive, "--commit", args.commit, "--sha256", checksum]
            subprocess.run(verify, check=True, stdout=sys.stderr)
            # Even with its exact trusted hash, a draft rehearsal is not a release.
            if args.rehearsal:
                normal = [*tool, "verify", archive, "--commit", args.commit, "--sha256", checksum]
                if subprocess.run(normal, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                    raise ValueError("Release verifier accepted provisional notice archive")
                from scoped_candidate_preflight import stage
                destination = Path(temp) / f"refused-{index}"
                try:
                    stage(archive, checksum, args.commit, destination, release=True)
                except (ValueError, OSError):
                    if destination.exists():
                        raise ValueError("Refused rehearsal left a staged tree")
                else:
                    raise ValueError("Release staging accepted provisional notice archive")
            if subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                raise ValueError("Overwrote existing archive")
            with archive.open("ab") as stream:
                stream.write(b"changed")
            if subprocess.run(verify, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                raise ValueError("Accepted modified archive")
        print(expected)


if __name__ == "__main__":
    main()
