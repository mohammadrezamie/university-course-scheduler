"""Verify embedded Estedad subset glyph programs in synthetic print artifacts."""
import re
import sys
from pypdf import PdfReader

def verify(path):
    reader = PdfReader(path, strict=True)
    seen = set()
    for page in reader.pages:
        fonts = page["/Resources"]["/Font"]
        for ref in fonts.values():
            font = ref.get_object()
            key = (ref.idnum, ref.generation)
            if key in seen:
                continue
            descriptor = font.get("/FontDescriptor")
            if descriptor is None and font.get("/Subtype") == "/Type0":
                descriptor = font["/DescendantFonts"][0].get_object().get("/FontDescriptor")
            if descriptor is None:
                continue
            descriptor = descriptor.get_object()
            name = str(descriptor.get("/FontName", ""))
            if not re.fullmatch(r"/[A-Z]{6}\+Estedad(?:[-\w]*)", name):
                continue
            if not font["/ToUnicode"].get_data():
                raise ValueError("Estedad has no Unicode map")
            if font.get("/Subtype") == "/Type3":
                programs = font["/CharProcs"]
                if not programs or not all(v.get_object().get_data() for v in programs.values()):
                    raise ValueError("Estedad glyph program missing")
            elif not any(k in descriptor and descriptor[k].get_object().get_data()
                         for k in ("/FontFile", "/FontFile2", "/FontFile3")):
                raise ValueError("Estedad font program missing")
            seen.add(key)
    if not seen:
        raise ValueError("No embedded subset Estedad font found")
    print(f"{len(seen)} embedded Estedad subset resources verified")

if __name__ == "__main__":
    verify(sys.argv[1])
