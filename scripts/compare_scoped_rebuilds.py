"""Compare exact public digest evidence from two separately rebuilt synthetic candidates."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

SHA256 = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")
LOCKS = {"research/laravel-rust-storage/Cargo.lock",
         "research/laravel-rust-storage/typed-ui/package-lock.json"}
TYPED = {"package-lock.json", "typed-lock-inventory.json", "typed-runtime-notices.txt",
         "typed-commit.txt", "dist/typed-views.js", "dist/typed-views.css"}
FILES = {"tested-commit.txt", "binary-sha256.txt", "non-promotable-rehearsal.sha256",
         "source-locks.sha256", "typed-build.sha256", "build-environment.txt",
         "planner-workload-metrics.json", "rehearsal-result.txt", "elf-sections.json"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(root, name):
    path = root / name
    require(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 1024 * 1024,
            "Missing or invalid evidence: " + name)
    return path.read_bytes()


def digest_rows(data, names):
    rows = {}
    for line in data.decode("ascii").splitlines():
        value, sep, name = line.partition("  ")
        require(sep and SHA256.fullmatch(value) and name in names and name not in rows,
                "Invalid or duplicate digest row")
        rows[name] = value
    require(set(rows) == names, "Incomplete digest rows")
    return rows


def evidence(root, commit):
    require(root.is_dir() and not root.is_symlink() and {p.name for p in root.iterdir()} == FILES,
            "Unexpected evidence members")
    data = {n: read(root, n) for n in FILES}
    require(data["tested-commit.txt"] == (commit + "\n").encode(), "Wrong tested commit")
    binary = data["binary-sha256.txt"].decode("ascii").strip()
    archive = data["non-promotable-rehearsal.sha256"].decode("ascii").strip()
    require(SHA256.fullmatch(binary) and SHA256.fullmatch(archive), "Invalid artifact digest")
    locks = digest_rows(data["source-locks.sha256"], LOCKS)
    typed = digest_rows(data["typed-build.sha256"], TYPED)
    require(typed["package-lock.json"] == locks["research/laravel-rust-storage/typed-ui/package-lock.json"]
            and typed["typed-commit.txt"] == hashlib.sha256((commit + "\n").encode()).hexdigest(),
            "Frontend provenance mismatch")
    metrics = json.loads(data["planner-workload-metrics.json"])
    require(metrics["syntheticOnly"] is True and metrics["build"] == "release" and
            metrics["binarySha256"] == binary and metrics["files"] == 205 and
            metrics["fullTerm"]["encryptedRestoreVerified"] is True and
            metrics["fullTerm"]["exactAllReportReadback"] is True,
            "Workload evidence not bound to optimized binary")
    require(b"two identical archives verified" in data["rehearsal-result.txt"] and
            b"staging, overwriting and tampering refused" in data["rehearsal-result.txt"],
            "Missing non-promotable rehearsal result")
    elf = json.loads(data["elf-sections.json"])
    require(elf["schemaVersion"] == 1 and elf["binarySha256"] == binary and
            type(elf["binaryBytes"]) is int and 64 <= elf["binaryBytes"] <= 512 * 1024 * 1024 and
            isinstance(elf["sections"], list) and 0 < len(elf["sections"]) <= 511,
            "ELF evidence not bound to optimized binary")
    return {"binarySha256": binary, "draftArchiveSha256": archive,
            "sourceLocks": locks, "typedBuild": typed,
            "buildEnvironmentSha256": hashlib.sha256(data["build-environment.txt"]).hexdigest(),
            "elfSections": elf["sections"]}


def compare(first, second, commit):
    require(COMMIT.fullmatch(commit), "Invalid commit")
    left, right = evidence(first, commit), evidence(second, commit)
    matches = {key: left[key] == right[key] for key in left if key != "elfSections"}
    sections_a = {s["index"]: s for s in left.pop("elfSections")}
    sections_b = {s["index"]: s for s in right.pop("elfSections")}
    changed = [{"index": i, "a": sections_a.get(i), "b": sections_b.get(i)}
               for i in sorted(set(sections_a) | set(sections_b)) if sections_a.get(i) != sections_b.get(i)]
    return {"schemaVersion": 1, "testedCommit": commit, "syntheticOnly": True,
            "publicationAllowed": False, "separateBuilds": 2, "matches": matches,
            "allMatch": all(matches.values()) and not changed, "replicaA": left, "replicaB": right,
            "differentElfSections": changed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", required=True)
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = compare(args.first, args.second, args.commit)
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(result, file, sort_keys=True, indent=2)
        file.write("\n")
    if not result["allMatch"]:
        sys.exit("Separate rebuild digest mismatch; review evidence before acceptance")
    print("Both separately rebuilt synthetic profiles matched; no publication or review approval")


if __name__ == "__main__":
    main()
