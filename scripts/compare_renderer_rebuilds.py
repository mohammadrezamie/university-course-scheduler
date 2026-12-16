"""Compare evidence from two independent synthetic renderer builds; never deploy."""
import hashlib
import json
import re
import sys
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_evidence(root, commit):
    root = Path(root)
    def read(name):
        return (root / name).read_bytes()
    def sha(name):
        value = read(name).decode().strip()
        require(re.fullmatch(r"[a-f0-9]{64}", value), f"Invalid digest: {name}")
        return value
    require(read("tested-commit.txt").decode().strip() == commit, "Evidence commit mismatch")
    require(read("qualification-stage.txt").decode().strip() ==
            "verified-transfer; sandbox-requested offline PNG smoke passed", "Incomplete replay")
    lock = read("renderer-lock-candidate.json")
    manifest = read("renderer-manifest.json")
    require(digest(lock) == sha("renderer-lock.sha256"), "Lock digest mismatch")
    require(digest(manifest) == sha("renderer-manifest.sha256"), "Manifest digest mismatch")
    data = json.loads(manifest)
    require(data["sourceCommit"] == commit and data["syntheticOnly"] is True
            and data["publicationAllowed"] is False, "Manifest scope mismatch")
    entries = data["files"]
    require(len(entries) == len({x["path"] for x in entries}), "Duplicate manifest path")
    license_file = [x for x in entries if x["path"] == "node/LICENSE"]
    require(len(license_file) == 1 and license_file[0]["mode"] == 256, "License mode mismatch")
    smoke = json.loads(read("renderer-smoke.json"))
    require(smoke["syntheticOnly"] is True and smoke["publicationAllowed"] is False
            and smoke["sandboxRequested"] is True and smoke["offlinePage"] is True
            and smoke["node"] == "26.15.0" and smoke["playwright"] == "1.66.0"
            and smoke["pngBytes"] > 8, "Unexpected smoke result")
    entry = json.loads(read("renderer-entrypoint.json"))
    require(entry == {"syntheticOnly": True, "publicationAllowed": False,
                      "packagedEntrypoint": True, "loopbackOnly": True,
                      "probes": 6, "backendRequests": 0, "gracefulStop": True},
            "Entrypoint process evidence missing or invalid")
    audit = json.loads(read("renderer-npm-audit.json"))["metadata"]["vulnerabilities"]
    require(audit["high"] == 0 and audit["critical"] == 0, "Audit gate failed")
    return {"manifestSha256": digest(manifest), "lockSha256": digest(lock),
            "archiveSha256": sha("renderer-archive.sha256"),
            "files": sum(x["type"] == "file" for x in entries),
            "directories": sum(x["type"] == "directory" for x in entries),
            "bytes": sum(x.get("bytes", 0) for x in entries),
            "chromium": smoke["chromium"]}


def compare(a, b, commit):
    require(re.fullmatch(r"[a-f0-9]{40}", commit), "Expected exact commit")
    left, right = read_evidence(a, commit), read_evidence(b, commit)
    require(left == right, "Independent renderer rebuild mismatch")
    return {"testedCommit": commit, "syntheticOnly": True, "publicationAllowed": False,
            "independentRebuildsMatched": True, **left}


if __name__ == "__main__":
    require(len(sys.argv) == 4, "Expected two evidence directories and commit")
    print(json.dumps(compare(*sys.argv[1:]), indent=2, sort_keys=True))
