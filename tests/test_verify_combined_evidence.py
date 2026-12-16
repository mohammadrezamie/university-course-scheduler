import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from verify_combined_evidence import verify


class CombinedEvidence(unittest.TestCase):
    def test_exact_gate_and_mutations(self):
        c,a,b="a"*40,"b"*64,"c"*64
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def put(name,data):
                (root/name).write_text(json.dumps(data) if isinstance(data,dict) else data)
            put("tested-commit.txt",c)
            put("native-debug-archive.sha256",a)
            put("qualification-stage.txt","verified-transfer; sandbox-requested offline PNG smoke passed")
            put("renderer-manifest.json",{"sourceCommit":c,"syntheticOnly":True,"publicationAllowed":False})
            put("renderer-lock-candidate.json",{})
            for name,file in (("renderer-manifest","renderer-manifest.json"),("renderer-lock","renderer-lock-candidate.json")):
                put(name+".sha256",hashlib.sha256((root/file).read_bytes()).hexdigest())
            put("renderer-archive.sha256","d"*64)
            put("renderer-smoke.json",{"syntheticOnly":True,"publicationAllowed":False,"sandboxRequested":True,
                "offlinePage":True,"node":"26.15.0","playwright":"1.66.0","pngBytes":100})
            put("renderer-entrypoint.json",{"syntheticOnly":True,"publicationAllowed":False,"packagedEntrypoint":True,
                "loopbackOnly":True,"probes":6,"backendRequests":0,"gracefulStop":True})
            put("renderer-npm-audit.json",{"metadata":{"vulnerabilities":{"high":0,"critical":0}}})
            reports={"educationXlsxExact":True,"studentXlsx":True,"weeklyPng":True,"mobilePngEntries":7,
                "denials":7,"studentProjectionPrivate":True,"structure":{"syntheticOnly":True,"publicationAllowed":False,
                "pngChunkCrcVerified":True,"mobileEntries":7,"weeklyDimensions":[840,1000],
                "education":{"columns":15,"printRows":10,"a4Landscape":True,"repeatHeaderRows":7,"pageNumbers":True,
                "numericZeroCapacity":True,"rtl":True},"student":{"twoSheets":True,"privateFieldsAbsent":True,"formulaFree":True}}}
            combined={"testedCommit":c,"syntheticOnly":True,"publicationAllowed":False,"debugArchiveVerified":True,
                "reviewedRelease":False,"nativeAndTransferredRenderer":True,"healthAndDenialProbes":13,
                "gracefulStop":True,"nativeSha256":b,"reports":reports}
            put("combined-runtime.json",combined)
            self.assertTrue(verify(root,c,a,b)["reportStructureVerified"])
            for name,data in (("tested-commit.txt","f"*40),("native-debug-archive.sha256","f"*64),
                ("renderer-manifest.json",{}),("renderer-lock-candidate.json",{"tampered":True}),
                ("qualification-stage.txt","pending"),("renderer-entrypoint.json",{}),
                ("renderer-npm-audit.json",{"metadata":{"vulnerabilities":{"high":1,"critical":0}}}),
                ("combined-runtime.json",dict(combined,nativeSha256="f"*64)),
                ("combined-runtime.json",dict(combined,reviewedRelease=True)),
                ("combined-runtime.json",dict(combined,reports=dict(reports,denials=6))),
                ("combined-runtime.json",dict(combined,reports=dict(reports,structure={}))),
                ("combined-runtime.json",'{"testedCommit":1,"testedCommit":2}')):
                p=root/name;old=p.read_bytes()
                try:
                    put(name,data)
                    with self.assertRaises((ValueError,KeyError)):
                        verify(root,c,a,b)
                finally:
                    p.write_bytes(old)
            (root/"combined-runtime.json").unlink()
            with self.assertRaises(ValueError):
                verify(root,c,a,b)
