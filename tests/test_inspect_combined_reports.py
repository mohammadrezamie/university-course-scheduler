import io
import struct
import unittest
import zipfile
import zlib
from inspect_combined_reports import archive, png, xml


def chunk(kind, data):
    return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)


class IndependentReportInspection(unittest.TestCase):
    def test_png_boundaries_and_crc(self):
        image=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(b"\0\0\0\0"))+chunk(b"IEND",b"")
        self.assertEqual(png(image),(1,1))
        for bad in (image[:-1],image+b"x",image[:30]+bytes([image[30]^1])+image[31:]):
            with self.assertRaises(ValueError):
                png(bad)

    def test_zip_entry_policy(self):
        def make(name, compression=zipfile.ZIP_STORED):
            b=io.BytesIO()
            with zipfile.ZipFile(b,"w",compression=compression) as z:
                z.writestr(name,b"fixture")
            return b.getvalue()
        self.assertEqual(archive(make("safe.xml")),{"safe.xml":b"fixture"})
        for bad in (make("../outside"),make("/absolute"),make("x",zipfile.ZIP_DEFLATED)):
            with self.assertRaises(ValueError):
                archive(bad)

    def test_xml_entity_refusal(self):
        self.assertEqual(xml(b"<a/>").tag,"a")
        with self.assertRaises(ValueError):
            xml(b'<!DOCTYPE a [<!ENTITY x "test">]><a>&x;</a>')
