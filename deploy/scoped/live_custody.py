"""Fixed, root-controlled live receiver inputs. Never grants service activation."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import time
from types import MappingProxyType

from receive_synthetic_candidate import (no_duplicates, reject_posix_acls, require,
                                         require_root_owned_ancestors)

CONTROL = Path("/etc/vahedchi-live")
IDENTITIES = (
    "commit", "archiveSha256", "runtimeBinarySha256", "runtimeManifestSha256",
    "rendererArchiveSha256", "rendererManifestSha256", "proxyConfigSha256",
    "serviceUnitSha256", "tlsPolicySha256", "hostProfileSha256", "origin", "storeId",
    "storeSchemaSha256", "backupPolicySha256", "recoveryPlanSha256", "realIntakeScopeSha256",
    "academicPolicySha256", "migrationPlanSha256", "rollbackPlanSha256",
)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def nonzero(value, length=64):
    return (type(value) is str and len(value) == length and
            re.fullmatch("[0-9a-f]+", value) and value != "0" * length)


def canonical(raw, fields):
    value = json.loads(raw, object_pairs_hook=no_duplicates)
    require(type(value) is dict and tuple(value) == fields and
            json.dumps(value, separators=(",", ":"), allow_nan=False).encode() + b"\n" == raw,
            "Noncanonical protected control")
    return value


def validate(inputs, schema, now):
    scope = canonical(inputs["scope"], ("schema", "mode", *IDENTITIES, "officialPublication"))
    trusted = canonical(inputs["trusted"], (*IDENTITIES, "scopeSha256"))
    scope_hash, evidence_hash = sha(inputs["scope"]), sha(inputs["evidence"])
    require(scope["schema"] == "vahedchi-activation-scope-v2" and scope["mode"] == "live"
            and scope["origin"] == "https://vahedchi.ir" and scope["officialPublication"] is False
            and nonzero(scope["commit"], 40) and nonzero(scope["storeId"], 32)
            and all(nonzero(scope[k]) for k in IDENTITIES if k.endswith("Sha256"))
            and len({scope[k] for k in ("archiveSha256", "rendererArchiveSha256", "runtimeBinarySha256")}) == 3
            and trusted["scopeSha256"] == scope_hash
            and all(trusted[k] == scope[k] for k in IDENTITIES), "Live scope or independent trust mismatch")
    permit = canonical(inputs["permit"], ("schema", "scopeSha256", "commit", "storeId",
                        "runtimeBinarySha256", "reviewEvidenceSha256", "issuedAt", "expiresAt",
                        "decision", "officialPublication"))
    request = canonical(inputs["request"], ("schema", "scopeSha256", "reviewEvidenceSha256",
                        "bundleSha256", "decision", "officialPublication"))
    for control in (permit, request):
        require(control["scopeSha256"] == scope_hash and control["reviewEvidenceSha256"] == evidence_hash
                and control["decision"] == "approved" and control["officialPublication"] is False,
                "Unapproved or mismatched live controls")
    issued, expires = permit["issuedAt"], permit["expiresAt"]
    require(permit["schema"] == "vahedchi-manual-activation-v1"
            and all(permit[k] == scope[k] for k in ("commit", "storeId", "runtimeBinarySha256"))
            and type(issued) is int and type(expires) is int and 0 < issued <= now < expires
            and expires - issued <= 86400 and request["schema"] == schema
            and nonzero(request["bundleSha256"]), "Invalid or expired receive permit")
    return MappingProxyType(scope), request["bundleSha256"], expires


def identity(info):
    return (info.st_dev, info.st_ino, info.st_uid, info.st_gid, info.st_mode, info.st_nlink,
            info.st_size, info.st_ctime_ns, info.st_mtime_ns)


def read_control(name, limit):
    path = CONTROL / name
    require(path.parent == CONTROL and path.resolve(strict=True) == path, "Indirect control path")
    require_root_owned_ancestors(CONTROL)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        fd = stream.fileno()
        info = os.fstat(fd)
        reject_posix_acls(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == 0
                and stat.S_IMODE(info.st_mode) == 0o640 and 0 < info.st_size <= limit,
                "Unsafe live receiver control")
        raw = stream.read(limit + 1)
        require(len(raw) == info.st_size and identity(info) == identity(os.fstat(fd)) == identity(path.lstat()),
                "Control changed while reading")
        return raw, identity(info)


class LiveCustody:
    """Pin opaque review evidence and an independent manual permit for one receive operation."""
    def __init__(self, request_name, request_schema):
        self._specs = {
            "scope": ("scope.json", 16384), "trusted": ("trusted.json", 16384),
            "permit": ("activation.json", 4096), "evidence": ("review-evidence.json", 1024 * 1024),
            "request": (request_name, 16384),
        }
        self._pins = self._read()
        started = time.monotonic_ns()
        self._wall = time.time_ns()
        self.scope, self.bundle_sha256, self._expires = validate(
            {key: pair[0] for key, pair in self._pins.items()}, request_schema, self._wall // 10**9)
        self._deadline = started + self._expires * 10**9 - self._wall
        self._valid = True
        self.check()

    def _read(self):
        return {key: read_control(*spec) for key, spec in self._specs.items()}

    def check(self):
        require(self._valid, "Revoked receive permit")
        self._valid = False
        require(self._read() == self._pins, "Receiver controls changed")
        now = time.time_ns()
        require(self._wall <= now < self._expires * 10**9 and time.monotonic_ns() < self._deadline,
                "Clock rollback or expired permit")
        self._wall = now
        self._valid = True
