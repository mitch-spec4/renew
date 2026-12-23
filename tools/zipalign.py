"""Copies a zip so every uncompressed entry starts on a 4-byte boundary (like Android's zipalign).
Usage: python3 zipalign.py in.apk out.apk"""
import sys, zipfile

src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
with zipfile.ZipFile(dst, "w") as zout:
    # resources.arsc first, like the Android tools do
    items = sorted(zin.infolist(), key=lambda i: (i.filename != "AndroidManifest.xml", i.filename != "resources.arsc"))
    for i in items:
        data = zin.read(i.filename)
        ni = zipfile.ZipInfo(i.filename, date_time=i.date_time)
        ni.compress_type = i.compress_type
        ni.external_attr = i.external_attr
        if i.compress_type == zipfile.ZIP_STORED:
            off = zout.fp.tell() + 30 + len(i.filename.encode())
            pad = (4 - off % 4) % 4
            ni.extra = b"\x00" * pad
        zout.writestr(ni, data)
