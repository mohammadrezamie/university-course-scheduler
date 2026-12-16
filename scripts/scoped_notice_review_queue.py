#!/usr/bin/env python3
"""Offline review aid: reconcile notice evidence; never authorize a release."""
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
        require(len(members) == len(MEMBERS) and
                {item.filename for item in members} == MEMBERS, "Unexpected archive members")
        require(sum(item.file_size for item in members) <= 16 * 1024 * 1024,
                "Uncompressed evidence exceeds bound")
        require(archive.testzip() is None, "Corrupt evidence")
        require(archive.read("tested-commit.txt").decode().strip() == commit, "Wrong commit")
        require(archive.read("source-lock.sha256").decode().strip() ==
                lock_sha + "  " + LOCK_PATH, "Wrong lock")
        inventory = json.loads(archive.read("rust-inventory.json"), object_pairs_hook=unique_pairs)
        coverage = json.loads(archive.read("notice-coverage.json"), object_pairs_hook=unique_pairs)
    require(inventory["schemaVersion"] == coverage["schemaVersion"] == 1, "Unknown schema")
    require(coverage["missingPackages"] == [], "Unresolved notices")
    declared = {}
    for package in inventory["packages"]:
        if package["source"] != "crates.io":
            continue
        key = (package["name"], package["version"])
        require(key not in declared, "Duplicate inventory package")
        declared[key] = package["license"]
    require(len(declared) == coverage["registryPackages"] > 0, "Inventory count mismatch")
    reviewed = {}
    for package in coverage["packages"]:
        key = (package["name"], package["version"])
        require(key in declared and key not in reviewed, "Missing or duplicate package identity")
        require(package["license"] == declared[key] and isinstance(package["license"], str)
                and package["license"].strip(), "License declaration mismatch")
        require(package["status"] == "candidates-found" and package["files"], "Missing candidates")
        names = set()
        for item in package["files"]:
            name = item["path"]
            path = PurePosixPath(name)
            require(name and not path.is_absolute() and ".." not in path.parts
                    and str(path) == name and "\\" not in name and name not in names,
                    "Invalid candidate path")
            require(type(item["bytes"]) is int and item["bytes"] > 0 and
                    HEX.fullmatch(item["sha256"]), "Invalid candidate digest or size")
            names.add(name)
        expression = package["license"]
        reviewed[key] = {"name": key[0], "version": key[1], "declaredLicense": expression,
                         "candidateFiles": len(names), "manualExpressionReview":
                         bool(re.search(r"\b(?:OR|AND|WITH)\b|/", expression)),
                         "reviewStatus": "pending"}
    require(reviewed.keys() == declared.keys(), "Coverage is incomplete")
    return {"schemaVersion": 1, "testedCommit": commit, "noticeArchiveSha256": archive_sha,
            "sourceLockSha256": lock_sha, "registryPackages": len(reviewed),
            "candidateFiles": sum(row["candidateFiles"] for row in reviewed.values()),
            "manualExpressionReview": sum(row["manualExpressionReview"] for row in reviewed.values()),
            "independentReviewRequired": True, "publicationAllowed": False,
            "packages": [reviewed[key] for key in sorted(reviewed)]}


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
