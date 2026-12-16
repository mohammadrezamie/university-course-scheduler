"""Strict same-commit synthetic combined runtime evidence gate; no promotion."""
import hashlib
import json
import re
import sys
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(root, commit, archive_sha, binary_sha):
    root = Path(root)
    require(re.fullmatch(r"[a-f0-9]{40}", commit) is not None, "Exact commit required")
    def hex_sha(value):
        require(isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}",value), "Invalid digest")
        return value
    def read(name):
        p = root / name
        require(p.is_file() and not p.is_symlink() and 0 < p.stat().st_size <= 2*1024*1024,
                "Missing or invalid evidence: " + name)
        return p.read_bytes()
    def sha(name):
        return hex_sha(read(name).decode().strip())
    def obj(name):
        def unique(pairs):
            d = dict(pairs)
            require(len(d)==len(pairs), "Duplicate evidence key")
            return d
        return json.loads(read(name), object_pairs_hook=unique)
    require(read("tested-commit.txt").decode().strip()==commit, "Commit mismatch")
    require(sha("native-debug-archive.sha256")==hex_sha(archive_sha), "Native archive mismatch")
    require(read("qualification-stage.txt").decode().strip()==
            "verified-transfer; sandbox-requested offline PNG smoke passed", "Incomplete renderer qualification")
    manifest = obj("renderer-manifest.json")
    require(manifest.get("sourceCommit")==commit and manifest.get("syntheticOnly") is True
            and manifest.get("publicationAllowed") is False, "Renderer scope")
    for name in ("renderer-manifest","renderer-lock"):
        filename = "renderer-manifest.json" if name=="renderer-manifest" else "renderer-lock-candidate.json"
        require(hashlib.sha256(read(filename)).hexdigest()==sha(name+".sha256"), "Renderer evidence digest mismatch")
    smoke=obj("renderer-smoke.json")
    require(smoke.get("syntheticOnly") is True and smoke.get("publicationAllowed") is False
            and smoke.get("sandboxRequested") is True and smoke.get("offlinePage") is True
            and smoke.get("node")=="26.15.0" and smoke.get("playwright")=="1.66.0"
            and type(smoke.get("pngBytes")) is int and smoke["pngBytes"]>8, "Renderer smoke")
    entry=obj("renderer-entrypoint.json")
    require(entry=={"syntheticOnly":True,"publicationAllowed":False,"packagedEntrypoint":True,
                   "loopbackOnly":True,"probes":6,"backendRequests":0,"gracefulStop":True}, "Entrypoint evidence")
    audit=obj("renderer-npm-audit.json")["metadata"]["vulnerabilities"]
    require(type(audit.get("high")) is int and type(audit.get("critical")) is int
            and audit["high"]==audit["critical"]==0, "Renderer audit gate")
    combined=obj("combined-runtime.json")
    expected={"testedCommit":commit,"syntheticOnly":True,"publicationAllowed":False,
              "debugArchiveVerified":True,"reviewedRelease":False,"nativeAndTransferredRenderer":True,
              "healthAndDenialProbes":13,"gracefulStop":True,"nativeSha256":hex_sha(binary_sha)}
    require(set(combined)==set(expected)|{"reports"} and
            all(type(combined[k]) is type(v) and combined[k]==v for k,v in expected.items()), "Combined evidence")
    reports=combined["reports"]
    expected_reports={"educationXlsxExact":True,"studentXlsx":True,"weeklyPng":True,
                      "mobilePngEntries":7,"denials":7,"studentProjectionPrivate":True}
    require(set(reports)==set(expected_reports)|{"structure"} and
            all(type(reports[k]) is type(v) and reports[k]==v for k,v in expected_reports.items()), "Report evidence")
    structure=reports["structure"]
    require(structure.get("syntheticOnly") is True and structure.get("publicationAllowed") is False
            and structure.get("pngChunkCrcVerified") is True and structure.get("mobileEntries")==7,
            "Report structural evidence")
    edu=structure["education"]
    require(edu=={"columns":15,"printRows":edu.get("printRows"),"a4Landscape":True,"repeatHeaderRows":7,
                  "pageNumbers":True,"numericZeroCapacity":True,"rtl":True}
            and type(edu.get("printRows")) is int and 9<=edu["printRows"]<=3008, "Education structure")
    require(structure["student"]=={"twoSheets":True,"privateFieldsAbsent":True,"formulaFree":True},
            "Student structure")
    week=structure["weeklyDimensions"]
    require(isinstance(week,list) and len(week)==2 and all(type(v) is int and 0<v<=20000 for v in week)
            and week[0]>=800,"Weekly dimensions")
    return {"testedCommit":commit,"syntheticOnly":True,"publicationAllowed":False,"reviewedRelease":False,
            "nativeArchiveSha256":archive_sha,"nativeBinarySha256":binary_sha,
            "rendererArchiveSha256":sha("renderer-archive.sha256"),
            "rendererManifestSha256":sha("renderer-manifest.sha256"),"rendererLockSha256":sha("renderer-lock.sha256"),
            "healthAndDenialProbes":13,"attachmentDenials":7,"reportStructureVerified":True}


if __name__=="__main__":
    require(len(sys.argv)==5,"Evidence directory, commit, native archive and binary digests required")
    print(json.dumps(verify(*sys.argv[1:]),sort_keys=True))
