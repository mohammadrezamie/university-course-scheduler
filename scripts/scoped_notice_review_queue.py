#!/usr/bin/env python3
"""Build a deduplicated, non-authorizing notice review queue from exact lock evidence."""
import argparse
import hashlib
import io
import json
import re
import zipfile
from pathlib import Path, PurePosixPath

HEX = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")
MEMBERS = {"notice-collection.txt", "rust-inventory.json", "notice-coverage.json",
           "source-lock.sha256", "tested-commit.txt"}
LOCK_PATH = "research/laravel-rust-storage/Cargo.lock"
COMPOUND = re.compile(r"\b(?:OR|AND|WITH)\b|/|\(|\)")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_pairs(items):
    result = {}
    for key, value in items:
        require(key not in result, "Duplicate JSON key")
        result[key] = value
    return result


def reconcile(raw, commit, archive_sha, lock_sha):
    require(COMMIT.fullmatch(commit) and HEX.fullmatch(archive_sha) and
            HEX.fullmatch(lock_sha), "Invalid trusted identity")
    require(len(raw) <= 8 * 1024 * 1024 and
            hashlib.sha256(raw).hexdigest() == archive_sha, "Archive digest mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        members = archive.infolist()
        names = [item.filename for item in members]
        require(len(members) == len(MEMBERS) and set(names) == MEMBERS and
                all(not item.is_dir() and item.file_size <= 8 * 1024 * 1024
                    for item in members), "Unexpected archive members")
        require(sum(item.file_size for item in members) <= 16 * 1024 * 1024,
                "Uncompressed evidence exceeds bound")
        require(archive.testzip() is None, "Corrupt evidence")
        require(archive.read("tested-commit.txt").decode().strip() == commit, "Wrong commit")
        require(archive.read("source-lock.sha256").decode().strip() ==
                lock_sha + "  " + LOCK_PATH, "Wrong lock")
        status = archive.read("notice-collection.txt").decode()
        require(status == "Bounded notice candidate collection completed. Independent license review still required.\n",
                "Unexpected notice collection status")
        inventory = json.loads(archive.read("rust-inventory.json"), object_pairs_hook=unique_pairs)
        coverage = json.loads(archive.read("notice-coverage.json"), object_pairs_hook=unique_pairs)
    require(inventory["schemaVersion"] == coverage["schemaVersion"] == 1, "Unknown schema")
    require(coverage["missingPackages"] == [] and isinstance(inventory["packages"], list)
            and isinstance(coverage["packages"], list), "Unresolved notices or invalid package arrays")
    declared = {}
    for package in inventory["packages"]:
        if package["source"] != "crates.io":
            continue
        key = (package["name"], package["version"])
        require(key not in declared, "Duplicate inventory package")
        require(isinstance(package["license"], str) and package["license"].strip(),
                "Missing declared license")
        declared[key] = package["license"]
    require(len(declared) == coverage["registryPackages"] > 0, "Inventory count mismatch")
    reviewed, expressions, candidate_texts = {}, {}, {}
    candidate_count = 0
    compound_packages = 0
    for package in coverage["packages"]:
        key = (package["name"], package["version"])
        require(key in declared and key not in reviewed, "Missing or duplicate package identity")
        expression = package["license"]
        require(expression == declared[key] and isinstance(expression, str) and expression.strip(),
                "License declaration mismatch")
        require(package["status"] == "candidates-found" and isinstance(package["files"], list)
                and package["files"], "Missing candidates")
        names_seen = set()
        files = []
        for item in package["files"]:
            name = item["path"]
            path = PurePosixPath(name)
            require(name and not path.is_absolute() and ".." not in path.parts
                    and str(path) == name and "\\" not in name and name not in names_seen,
                    "Invalid candidate path")
            require(type(item["bytes"]) is int and 0 < item["bytes"] <= 512 * 1024
                    and isinstance(item["sha256"], str) and HEX.fullmatch(item["sha256"]),
                    "Invalid candidate digest or size")
            names_seen.add(name)
            ref = {"package": key[0], "version": key[1], "path": name}
            group = candidate_texts.setdefault(item["sha256"], {
                "sha256": item["sha256"], "bytes": item["bytes"], "references": []})
            require(group["bytes"] == item["bytes"], "Digest/size disagreement")
            group["references"].append(ref)
            files.append({"path": name, "bytes": item["bytes"], "sha256": item["sha256"]})
            candidate_count += 1
        expressions.setdefault(expression, []).append(key[0] + "@" + key[1])
        compound_packages += bool(COMPOUND.search(expression))
        reviewed[key] = {"name": key[0], "version": key[1], "declaredLicense": expression,
                         "candidateFiles": files, "reviewStatus": "pending"}
    require(reviewed.keys() == declared.keys(), "Coverage is incomplete")
    unique_bytes = sum(item["bytes"] for item in candidate_texts.values())
    expression_rows = [{
        "expression": expression,
        "packageCount": len(packages),
        "packages": sorted(packages),
        "manualReviewRequired": bool(COMPOUND.search(expression)),
        "reviewStatus": "pending",
    } for expression, packages in sorted(expressions.items())]
    return {
        "schemaVersion": 1,
        "testedCommit": commit,
        "noticeEvidenceArchiveSha256": archive_sha,
        "sourceLockSha256": lock_sha,
        "summary": {
            "registryPackages": len(reviewed),
            "candidateFiles": candidate_count,
            "uniqueCandidateTexts": len(candidate_texts),
            "duplicateCandidateReferences": candidate_count - len(candidate_texts),
            "uniqueCandidateBytes": unique_bytes,
            "uniqueDeclaredExpressions": len(expressions),
            "compoundExpressionPackages": compound_packages,
            "compoundExpressions": sum(row["manualReviewRequired"] for row in expression_rows),
        },
        "independentReviewRequired": True,
        "publicationAllowed": False,
        "licenseExpressions": expression_rows,
        "candidateTexts": [candidate_texts[key] for key in sorted(candidate_texts)],
        "packages": [reviewed[key] for key in sorted(reviewed)],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--archive-sha256", required=True)
    parser.add_argument("--lock-sha256", required=True)
    args = parser.parse_args()
    with args.archive.open("rb") as stream:
        raw = stream.read(8 * 1024 * 1024 + 1)
    print(json.dumps(reconcile(raw, args.commit, args.archive_sha256, args.lock_sha256),
                     sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
