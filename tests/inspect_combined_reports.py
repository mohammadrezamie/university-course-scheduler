"""Independent stdlib inspection of private synthetic HTTP attachments.
Emit only structural evidence, never cell contents or report bytes.
"""
import io
import json
import re
import struct
import sys
import zipfile
import zlib
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
LIMIT = 65 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def archive(data, max_entries=32):
    require(0 < len(data) <= LIMIT, "Archive size")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        require(0 < len(names) <= max_entries and len(names) == len(set(names)), "Archive entry count")
        require(all(not i.is_dir() and not i.filename.startswith("/") and
                    ".." not in PurePosixPath(i.filename).parts and "\\" not in i.filename and
                    i.compress_type == zipfile.ZIP_STORED and not i.flag_bits & 1
                    for i in infos), "Unexpected archive entry")
        require(sum(i.file_size for i in infos) <= LIMIT, "Archive expansion limit")
        require(z.testzip() is None, "Archive CRC")
        return {i.filename: z.read(i) for i in infos}


def xml(data):
    require(len(data) <= 8 * 1024 * 1024 and b"<!DOCTYPE" not in data.upper()
            and b"<!ENTITY" not in data.upper(), "Unsafe XML")
    return ET.fromstring(data)


def workbook(data):
    entries = archive(data)
    expected = {"[Content_Types].xml", "_rels/.rels", "xl/workbook.xml",
                "xl/_rels/workbook.xml.rels", "xl/styles.xml",
                "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"}
    require(set(entries) == expected, "Unexpected workbook parts")
    docs = {name: xml(value) for name, value in entries.items()}
    for name in ("_rels/.rels", "xl/_rels/workbook.xml.rels"):
        require(all(r.get("TargetMode") != "External" and "://" not in r.get("Target", "")
                    for r in docs[name].findall(REL + "Relationship")), "External relationship")
    for name in ("xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"):
        require(not docs[name].findall(".//" + NS + "f"), "Unexpected formula")
    return entries, docs


def education(data):
    entries, docs = workbook(data)
    sheet = docs["xl/worksheets/sheet2.xml"]
    rows = sheet.findall(NS + "sheetData/" + NS + "row")
    require(9 <= len(rows) <= 3008, "Unexpected printable rows")
    for index, row in enumerate(rows, 1):
        require(row.get("r") == str(index), "Row order")
        cells = row.findall(NS + "c")
        require([c.get("r") for c in cells] == [chr(65+i)+str(index) for i in range(15)], "15 columns required")
        require(0 < float(row.get("ht", "0")) <= 400, "Row height")
    last = len(rows)
    require(sheet.find(NS+"dimension").get("ref") == f"A1:O{last}", "Print dimension")
    setup = sheet.find(NS+"pageSetup")
    require(all(setup.get(k)==v for k,v in {"paperSize":"9","orientation":"landscape",
            "fitToWidth":"1","fitToHeight":"0"}.items()), "A4 landscape setup")
    require(sheet.find(NS+"sheetViews/"+NS+"sheetView").get("rightToLeft")=="1", "RTL sheet")
    require(sheet.find(NS+"sheetViews/"+NS+"sheetView/"+NS+"pane").get("ySplit")=="7", "Frozen header")
    merges = {m.get("ref") for m in sheet.findall(NS+"mergeCells/"+NS+"mergeCell")}
    require({"H6:I6","A1:O1",f"A{last}:O{last}"} <= merges, "Grouped header")
    names = {n.get("name"):n for n in docs["xl/workbook.xml"].findall(NS+"definedNames/"+NS+"definedName")}
    require(set(names)=={"_xlnm.Print_Area","_xlnm.Print_Titles"} and
            all(n.get("localSheetId")=="1" for n in names.values()), "Print names")
    require(names["_xlnm.Print_Area"].text.endswith(f"!$A$1:$O${last}") and
            names["_xlnm.Print_Titles"].text.endswith("!$1:$7"), "Repeated print header")
    footer = sheet.findtext(NS+"headerFooter/"+NS+"oddFooter", "")
    require("&P" in footer and "&N" in footer, "Page numbering")
    zero = rows[7].find(NS+"c[@r='H8']")
    require(zero is not None and zero.get("t") is None and zero.findtext(NS+"v")=="0", "Numeric zero capacity")
    require(b"ADMIN_NOTES" in entries["xl/worksheets/sheet2.xml"], "Missing synthetic education note")
    return {"columns":15,"printRows":last,"a4Landscape":True,"repeatHeaderRows":7,
            "pageNumbers":True,"numericZeroCapacity":True,"rtl":True}


def student(data):
    entries, docs = workbook(data)
    require(all(b"ADMIN_NOTES" not in value and b"001-A" not in value for value in entries.values()),
            "Private education field in student workbook")
    require(len(docs["xl/workbook.xml"].findall(NS+"sheets/"+NS+"sheet")) == 2, "Student sheet count")
    return {"twoSheets":True,"privateFieldsAbsent":True,"formulaFree":True}


def png(data):
    require(8 < len(data) <= LIMIT and data[:8] == b"\x89PNG\r\n\x1a\n", "PNG signature")
    i = 8
    dimensions = None
    idat = False
    count = 0
    while i + 12 <= len(data):
        n = struct.unpack_from(">I",data,i)[0]
        require(n <= LIMIT and i + 12 + n <= len(data), "PNG chunk boundary")
        kind, payload = data[i+4:i+8],data[i+8:i+8+n]
        require(zlib.crc32(kind+payload)&0xffffffff == struct.unpack_from(">I",data,i+8+n)[0], "PNG chunk CRC")
        count += 1
        require(count <= 10000, "PNG chunk count")
        if count == 1:
            require(kind==b"IHDR" and n==13, "PNG header")
            dimensions = struct.unpack_from(">II",payload)
            require(all(0 < v <= 20000 for v in dimensions), "PNG dimensions")
        else:
            require(kind!=b"IHDR", "Duplicate PNG header")
        if kind==b"IDAT":
            idat = True
        i += n+12
        if kind==b"IEND":
            require(n==0 and idat and i==len(data), "PNG end")
            return dimensions
    raise ValueError("Missing PNG end")


def inspect(root):
    root=Path(root)
    require(set(p.name for p in root.iterdir())=={"education.xlsx","student.xlsx","weekly.png","mobile.zip"},
            "Unexpected private report files")
    def read(name):
        p=root/name
        require(p.is_file() and not p.is_symlink() and 0<p.stat().st_size<=LIMIT,"Report size or type")
        return p.read_bytes()
    e=education(read("education.xlsx"))
    s=student(read("student.xlsx"))
    week=png(read("weekly.png"))
    require(week[0]>=800,"Weekly width")
    mobile=archive(read("mobile.zip"),7)
    require(set(mobile)=={f"mobile-day-{i}-part-1.png" for i in range(7)},"Mobile entries")
    require(all(png(v)[0]==840 for v in mobile.values()),"Mobile width")
    return {"syntheticOnly":True,"publicationAllowed":False,"education":e,"student":s,
            "weeklyDimensions":list(week),"mobileEntries":7,"pngChunkCrcVerified":True}


if __name__=="__main__":
    require(len(sys.argv)==2,"Private fixture directory required")
    print(json.dumps(inspect(sys.argv[1]),sort_keys=True))
