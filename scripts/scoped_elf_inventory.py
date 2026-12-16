"""Sanitized section digests for a qualified ELF64 little-endian x86-64 executable."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import struct

MAX_BINARY = 512 * 1024 * 1024
SECTION_NAME = re.compile(r"[.A-Za-z0-9_+/-]{1,128}")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def inventory(path):
    require(path.is_file() and not path.is_symlink() and 64 <= path.stat().st_size <= MAX_BINARY,
            "Invalid ELF input")
    data = path.read_bytes()
    require(64 <= len(data) <= MAX_BINARY and data[:6] == b"\x7fELF\x02\x01" and
            data[18:20] == b"\x3e\x00", "Not little-endian x86-64 ELF")
    offset = struct.unpack_from("<Q", data, 40)[0]
    entry_size, count, string_index = struct.unpack_from("<HHH", data, 58)
    require(entry_size == 64 and 2 <= count <= 512 and 0 < string_index < count and
            offset >= 64 and offset + entry_size * count <= len(data), "Invalid section table")
    headers = [struct.unpack_from("<IIQQQQIIQQ", data, offset + i * entry_size) for i in range(count)]
    names = headers[string_index]
    require(names[1] == 3 and 0 < names[5] <= 65536 and names[4] + names[5] <= len(data),
            "Invalid section name table")
    table = data[names[4]:names[4] + names[5]]
    sections = []
    for index, (name_at, kind, flags, address, start, size, _, _, _, _) in enumerate(headers):
        if index == 0:
            continue
        require(name_at < len(table), "Invalid section name")
        end = table.find(b"\0", name_at)
        require(end >= 0, "Unterminated section name")
        name = table[name_at:end].decode("ascii")
        require(SECTION_NAME.fullmatch(name) and size <= MAX_BINARY, "Invalid section")
        # SHT_NOBITS has memory size but no bytes in the file.
        require(kind == 8 or start + size <= len(data), "Section exceeds ELF")
        sha = None if kind == 8 else hashlib.sha256(memoryview(data)[start:start + size]).hexdigest()
        sections.append({"index": index, "name": name, "type": kind, "flags": flags, "address": address,
                         "offset": start, "bytes": size, "sha256": sha})
    return {"schemaVersion": 1, "binarySha256": hashlib.sha256(data).hexdigest(),
            "binaryBytes": len(data), "sections": sections}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(inventory(args.binary), file, sort_keys=True, indent=2)
        file.write("\n")
